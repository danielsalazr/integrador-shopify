"""Laboratorio local independiente. No importar desde la API ni desde workers."""
import argparse
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
import hashlib
import json
import os
from pathlib import Path
import re
import time

import sqlglot
from sqlglot import exp

ROOT = Path(__file__).resolve().parent
QUERIES = {name: ROOT / 'queries' / f'{name}.sql' for name in (
    'connection-check', 'schema-columns', 'purchase-variants', 'purchase-history', 'purchase-history-control', 'catalog-make-to-stock')}


class LabError(Exception):
    """Mensaje seguro; nunca contiene SQL, parámetros o errores del driver."""


def validate_select(sql):
    try:
        statements = [node for node in sqlglot.parse(sql, read='tsql') if node is not None]
    except Exception:
        raise LabError('SQL inválido para este laboratorio.') from None
    if len(statements) != 1 or not isinstance(statements[0], (exp.Select, exp.Union)):
        raise LabError('Solo se admite una consulta SELECT.')
    tree = statements[0]
    forbidden = {'into', 'insert', 'update', 'delete', 'merge', 'create', 'drop',
                 'alter', 'command', 'execute', 'transaction', 'nextvaluefor',
                 'lock', 'withtablehint', 'hint', 'grant', 'revoke', 'copy'}
    for node in tree.walk():
        if node.key.lower() in forbidden:
            raise LabError('La consulta incluye operaciones no permitidas.')
        if isinstance(node, exp.Table):
            if node.catalog or node.db.lower() not in ('', 'dbo', 'sys'):
                raise LabError('No se permiten accesos a otros catálogos o esquemas.')
            if not isinstance(node.this, exp.Identifier):
                raise LabError('No se permiten fuentes dinámicas o funciones de tabla.')
        if isinstance(node, exp.Anonymous):
            # GETDATE se puede representar como función anónima según el dialecto.
            if node.name.upper() not in ('GETDATE',):
                raise LabError('No se permiten funciones personalizadas o externas.')
    return tree


def parameters_for(name, values):
    if not isinstance(values, dict):
        raise LabError('Los parámetros deben ser un objeto JSON.')
    if name == 'catalog-make-to-stock':
        if set(values) != {'itemId'} or type(values['itemId']) is not int or not 1 <= values['itemId'] <= 2147483647:
            raise LabError('El catálogo requiere únicamente itemId entero positivo.')
        return [values['itemId']]
    if name in ('purchase-history', 'purchase-history-control'):
        if set(values) != {'customerNit'}:
            raise LabError('El histórico requiere únicamente customerNit, sin itemId ni top.')
        nit = values['customerNit']
        if not isinstance(nit, str) or not nit.strip() or len(nit) > 100:
            raise LabError('Identificador de cliente inválido.')
        return [nit.strip()]
    if name != 'purchase-variants':
        if values:
            raise LabError('Esta consulta no utiliza parámetros.')
        return []
    if set(values) != {'top', 'customerNit', 'itemId'}:
        raise LabError('Faltan parámetros o hay parámetros desconocidos.')
    top, nit, item_id = values['top'], values['customerNit'], values['itemId']
    if type(top) is not int or not 1 <= top <= 20 or type(item_id) is not int or not 1 <= item_id <= 2147483647:
        raise LabError('Top o ítem fuera del rango admitido.')
    if not isinstance(nit, str) or not nit.strip() or len(nit) > 100:
        raise LabError('Identificador de cliente inválido.')
    return [top, nit.strip(), item_id]


def resolve_property(value):
    if not isinstance(value, str):
        raise LabError('Configuración de conexión incompleta.')
    def replace(match):
        name, _, default = match.group(1).partition(':')
        result = os.environ.get(name, default)
        if not result:
            raise LabError('Falta una variable privada de conexión.')
        return result
    return re.sub(r'\$\{([^{}]+)\}', replace, value)


def odbc_value(value):
    return '{' + value.replace('}', '}}') + '}'


def connection_from_erp(path, trust_server_certificate=False):
    # Lectura en memoria de configuración ya disponible, sin copiar credenciales.
    import yaml
    try:
        config = yaml.safe_load(path.read_text(encoding='utf-8'))
        source = config['spring']['datasource']['db-ebusiness']
        jdbc = resolve_property(source['jdbc-url'])
        username = resolve_property(source['username'])
        password = resolve_property(source['password'])
        if not jdbc.startswith('jdbc:sqlserver://'):
            raise ValueError()
        address, *options = jdbc[len('jdbc:sqlserver://'):].split(';')
        properties = dict(option.split('=', 1) for option in options if '=' in option)
        properties = {key.lower(): value for key, value in properties.items()}
        database = properties.get('databasename') or properties.get('database')
        if not address or not database:
            raise ValueError()
        server = re.sub(r':(\d+)$', r',\1', address)
        encrypt = properties.get('encrypt', 'true').lower()
        trust = properties.get('trustservercertificate', 'false').lower()
        if trust_server_certificate:
            trust = 'true'
        if encrypt not in ('true', 'false') or trust not in ('true', 'false'):
            raise ValueError()
        return ';'.join([
            'DRIVER={ODBC Driver 18 for SQL Server}', 'SERVER=' + odbc_value(server),
            'DATABASE=' + odbc_value(database), 'UID=' + odbc_value(username),
            'PWD=' + odbc_value(password), 'APP=SiesaQueryLab', 'ApplicationIntent=ReadOnly',
            'Encrypt=' + ('yes' if encrypt == 'true' else 'no'),
            'TrustServerCertificate=' + ('yes' if trust == 'true' else 'no'),
        ])
    except LabError:
        raise
    except Exception:
        raise LabError('No se pudo leer la configuración privada ERP.') from None


def execute_select(connect, connection_string, sql, parameters, row_limit=200, max_rows=500):
    validate_select(sql)
    if type(max_rows) is not int or not 1 <= max_rows <= 50000 or type(row_limit) is not int or not 1 <= row_limit <= max_rows:
        raise LabError('Límite de filas inválido para esta consulta.')
    connection = None
    try:
        connection = connect(connection_string, timeout=5, autocommit=False, readonly=True)
        connection.timeout = 15
        cursor = connection.cursor()
        cursor.execute('SET LOCK_TIMEOUT 5000')
        cursor.execute('SET DEADLOCK_PRIORITY LOW')
        cursor.execute(f'SET ROWCOUNT {row_limit + 1}')
        cursor.execute(sql, parameters)
        columns = [column[0] for column in cursor.description]
        if len(columns) != len(set(columns)):
            raise LabError('Utiliza alias únicos para las columnas del JSON.')
        rows = cursor.fetchmany(row_limit + 1)
        return {'columns': columns, 'rows': [dict(zip(columns, row)) for row in rows[:row_limit]],
                'truncated': len(rows) > row_limit}
    except LabError:
        raise
    except Exception:
        raise LabError('No se pudo ejecutar la lectura; detalles privados omitidos.') from None
    finally:
        if connection is not None:
            try:
                connection.rollback()
            finally:
                connection.close()


def validate_history(result, customer_nit):
    required = {'customerNit', 'itemId', 'idExt1', 'extension1', 'idExt2', 'extension2',
                'quantityClass511', 'quantityClass517', 'lastDateClass511'}
    missing_columns = len(required - set(result['columns']))
    seen, items = set(), set()
    invalid_rows, duplicate_rows = 0, 0
    for row in result['rows']:
        valid = not missing_columns
        nit, item_id = row.get('customerNit'), row.get('itemId')
        valid &= isinstance(nit, str) and nit.strip() == customer_nit.strip()
        valid &= type(item_id) is int and 1 <= item_id <= 2147483647
        for field in ('idExt1', 'idExt2', 'extension1', 'extension2'):
            valid &= row.get(field) is None or isinstance(row.get(field), str)
        try:
            quantity511 = Decimal(str(row.get('quantityClass511')))
            quantity517 = Decimal(str(row.get('quantityClass517')))
            valid &= quantity511.is_finite() and quantity511 > 0 and quantity517.is_finite()
        except (InvalidOperation, ValueError):
            valid = False
        value = row.get('lastDateClass511')
        if isinstance(value, str):
            try:
                value = datetime.fromisoformat(value)
            except ValueError:
                value = None
        valid &= isinstance(value, date)
        if not valid:
            invalid_rows += 1
            continue
        key = (item_id, (row.get('idExt1') or '').strip(), (row.get('idExt2') or '').strip())
        if key in seen:
            duplicate_rows += 1
        seen.add(key)
        items.add(item_id)
    complete = not result['truncated']
    return {'completeWithinScope': complete, 'missingColumnCount': missing_columns,
            'invalidRowCount': invalid_rows, 'duplicateVariantCount': duplicate_rows,
            'distinctItemCount': len(items), 'distinctVariantCount': len(seen),
            'hasRows': bool(result['rows']),
            'technicalValidationPassed': complete and not (missing_columns or invalid_rows or duplicate_rows),
            'scope': {'company': '1', 'operationCenter': '001', 'months': 6},
            'candidateHistoryPublished': False}


def compare_history_control(history, control, customer_nit):
    validation = validate_history(history, customer_nit)
    if control['truncated'] or len(control['rows']) != 1:
        raise LabError('El control agregado no está completo.')
    row = control['rows'][0]
    def normalized_date(value):
        if value is None:
            return None
        if isinstance(value, str):
            value = datetime.fromisoformat(value)
        return value.isoformat()
    try:
        dates = [normalized_date(record['lastDateClass511']) for record in history['rows']]
        checks = {
            'historyIntegrity': validation['technicalValidationPassed'],
            'variantCount': len(history['rows']) == row['variantCount'],
            'itemCount': validation['distinctItemCount'] == row['itemCount'],
            'quantityClass511': sum((Decimal(str(record['quantityClass511'])) for record in history['rows']), Decimal(0)) == Decimal(str(row['quantityClass511'])),
            'quantityClass517': sum((Decimal(str(record['quantityClass517'])) for record in history['rows']), Decimal(0)) == Decimal(str(row['quantityClass517'])),
            'lastDateClass511': (max(dates) if dates else None) == normalized_date(row['lastDateClass511']),
        }
    except (KeyError, ValueError, InvalidOperation, TypeError):
        raise LabError('No se pudo contrastar el formato del histórico y el control.') from None
    return {'checks': checks, 'allChecksPassed': all(checks.values()), 'candidateHistoryPublished': False}


def main(argv=None):
    parser = argparse.ArgumentParser(description='Laboratorio SELECT local, independiente del integrador.')
    parser.add_argument('--query', choices=QUERIES, required=True)
    parser.add_argument('--erp-config', type=Path)
    parser.add_argument('--parameters', type=Path)
    parser.add_argument('--row-limit', type=int)
    parser.add_argument('--validate-only', action='store_true')
    parser.add_argument('--save-private', action='store_true')
    parser.add_argument('--compare-private-history', type=Path, help='Contrastar control agregado con un JSON privado del histórico del mismo cliente.')
    parser.add_argument('--trust-server-certificate', action='store_true', help='Aceptar explícitamente el certificado interno en esta prueba local.')
    args = parser.parse_args(argv)
    try:
        if args.compare_private_history and args.query != 'purchase-history-control':
            raise LabError('La comparación corresponde a purchase-history-control.')
        sql = QUERIES[args.query].read_text(encoding='utf-8')
        tree = validate_select(sql)
        example = 'history.parameters.example.json' if args.query in ('purchase-history', 'purchase-history-control') else 'parameters.example.json'
        if args.query == 'catalog-make-to-stock':
            example = 'catalog.parameters.example.json'
        values = json.loads(args.parameters.read_text(encoding='utf-8')) if args.parameters else (
            json.loads((ROOT / example).read_text(encoding='utf-8')) if args.query in ('purchase-variants', 'purchase-history', 'purchase-history-control', 'catalog-make-to-stock') else {})
        parameters = parameters_for(args.query, values)
        if len(list(tree.find_all(exp.Placeholder))) != len(parameters):
            raise LabError('La consulta y sus parámetros no coinciden.')
        summary = {'query': args.query, 'queryHash': hashlib.sha256(sql.encode()).hexdigest(), 'validated': True}
        if not args.validate_only:
            if not args.erp_config:
                raise LabError('Indica el archivo privado ERP con --erp-config.')
            import pyodbc
            started = time.monotonic()
            is_history = args.query == 'purchase-history'
            is_catalog = args.query == 'catalog-make-to-stock'
            maximum = 50000 if is_history else (5000 if is_catalog else 500)
            row_limit = args.row_limit if args.row_limit is not None else (maximum if is_history or is_catalog else 200)
            result = execute_select(pyodbc.connect, connection_from_erp(args.erp_config, args.trust_server_certificate), sql, parameters, row_limit, max_rows=maximum)
            summary.update({'executed': True, 'rowCount': len(result['rows']), 'columns': result['columns'],
                            'truncated': result['truncated'], 'elapsedMs': round((time.monotonic() - started) * 1000)})
            if is_history:
                result['source'] = {'query': args.query, 'queryHash': summary['queryHash'],
                                    'capturedAt': datetime.now(timezone.utc).isoformat(),
                                    'company': '1', 'operationCenter': '001', 'months': 6}
                summary['validation'] = validate_history(result, parameters[0])
                result['validation'] = summary['validation']
            if args.compare_private_history:
                history = json.loads(args.compare_private_history.read_text(encoding='utf-8'))
                summary['reconciliation'] = compare_history_control(history, result, parameters[0])
                result['reconciliation'] = summary['reconciliation']
            if args.save_private:
                folder = ROOT / '.private' / 'results'
                folder.mkdir(parents=True, exist_ok=True)
                (folder / f'{args.query}.json').write_text(json.dumps(result, ensure_ascii=False, default=str, indent=2), encoding='utf-8')
                summary['savedPrivate'] = True
        print(json.dumps(summary, ensure_ascii=False))
        failed = summary.get('validation', {}).get('technicalValidationPassed') is False or summary.get('reconciliation', {}).get('allChecksPassed') is False
        return 2 if failed else 0
    except LabError as error:
        print(json.dumps({'ok': False, 'message': str(error)}, ensure_ascii=False))
        return 1
    except Exception:
        print(json.dumps({'ok': False, 'message': 'No se pudo completar la prueba; no se muestran datos privados.'}, ensure_ascii=False))
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
