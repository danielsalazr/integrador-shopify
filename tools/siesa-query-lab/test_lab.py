import contextlib
import io
import json
from datetime import datetime
from decimal import Decimal
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock

import lab


class LabTests(unittest.TestCase):
    def test_real_query_files_are_selects(self):
        for path in lab.QUERIES.values():
            lab.validate_select(path.read_text(encoding='utf-8'))

    def test_blocks_writes_multiple_statements_and_external_execution(self):
        for sql in [
            'DELETE FROM dbo.t120_mc_items', 'SELECT 1; DELETE FROM dbo.t120_mc_items',
            'SELECT 1 INTO dbo.new_table', 'WITH x AS (SELECT 1 AS a) DELETE FROM dbo.x',
            "SELECT * FROM OPENQUERY(remote, 'SELECT 1')", 'SELECT dbo.custom_function()',
            'SELECT NEXT VALUE FOR dbo.sequence_name', 'SELECT * FROM remote.db.dbo.table_name',
            'SELECT * FROM dbo.items WITH (UPDLOCK)', 'EXEC dbo.procedure_name',
        ]:
            with self.subTest(sql=sql), self.assertRaises(lab.LabError):
                lab.validate_select(sql)

    def test_literals_and_comments_do_not_become_instructions(self):
        lab.validate_select("SELECT 'DELETE; INTO' AS example /* UPDATE is a comment */")
        lab.validate_select('WITH x AS (SELECT 1 AS a) SELECT a FROM x')

    def test_validates_and_binds_parameters_without_interpolation(self):
        values = {'top': 20, 'customerNit': "FICTICIO';DELETE--", 'itemId': 1}
        self.assertEqual(lab.parameters_for('purchase-variants', values), [20, "FICTICIO';DELETE--", 1])
        for value in [{}, {**values, 'top': True}, {**values, 'top': 21}, {**values, 'itemId': 0}, {**values, 'extra': 1}]:
            with self.assertRaises(lab.LabError):
                lab.parameters_for('purchase-variants', value)

    def test_odbc_credentials_are_escaped_and_not_copied(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'config.yml'
            path.write_text('spring:\n  datasource:\n    db-ebusiness:\n      jdbc-url: "jdbc:sqlserver://localhost:1433;databaseName=Ficticia"\n      username: "usuario-ficticio"\n      password: "ficticia};clave"\n', encoding='utf-8')
            connection = lab.connection_from_erp(path)
            self.assertIn('PWD={ficticia}};clave}', connection)
            self.assertIn('SERVER={localhost,1433}', connection)
            self.assertIn('Encrypt=yes', connection)
            self.assertIn('TrustServerCertificate=no', connection)
            self.assertIn('TrustServerCertificate=yes', lab.connection_from_erp(path, True))

    def test_limits_results_and_always_rolls_back_without_commit(self):
        connection = Mock()
        cursor = connection.cursor.return_value
        cursor.description = [('value',)]
        cursor.fetchmany.return_value = [(1,), (2,), (3,)]
        connect = Mock(return_value=connection)
        result = lab.execute_select(connect, 'private', 'SELECT ? AS value', [1], 2)
        self.assertEqual(result['rows'], [{'value': 1}, {'value': 2}])
        self.assertTrue(result['truncated'])
        self.assertIn(unittest.mock.call('SELECT ? AS value', [1]), cursor.execute.call_args_list)
        connect.assert_called_once_with('private', timeout=5, autocommit=False, readonly=True)
        connection.rollback.assert_called_once()
        connection.close.assert_called_once()
        connection.commit.assert_not_called()

    def test_rejects_before_connecting_and_redacts_driver_errors(self):
        connect = Mock(side_effect=Exception('PASSWORD-NO-PUBLICAR'))
        with self.assertRaises(lab.LabError):
            lab.execute_select(connect, 'private', 'SELECT 1 INTO dbo.x', [])
        connect.assert_not_called()
        with self.assertRaises(lab.LabError) as error:
            lab.execute_select(connect, 'private', 'SELECT 1', [])
        self.assertNotIn('PASSWORD', str(error.exception))

    def test_query_error_still_rolls_back(self):
        connection = Mock()
        connection.cursor.return_value.execute.side_effect = Exception('NIT-NO-PUBLICAR')
        with self.assertRaises(lab.LabError):
            lab.execute_select(Mock(return_value=connection), 'private', 'SELECT 1', [])
        connection.rollback.assert_called_once()
        connection.close.assert_called_once()

    def test_validate_only_never_connects_or_prints_parameters(self):
        with contextlib.redirect_stdout(io.StringIO()) as output:
            code = lab.main(['--query', 'purchase-variants', '--validate-only'])
        self.assertEqual(code, 0)
        result = json.loads(output.getvalue())
        self.assertTrue(result['validated'])
        self.assertNotIn('customerNit', result)
        self.assertNotIn('SOLO-PRUEBA', output.getvalue())

    def test_history_has_one_customer_parameter_and_no_item_filter_or_top(self):
        from sqlglot import exp
        tree = lab.validate_select(lab.QUERIES['purchase-history'].read_text(encoding='utf-8'))
        self.assertEqual(len(list(tree.find_all(exp.Placeholder))), 1)
        self.assertIsNone(tree.args.get('limit'))
        self.assertFalse(any(column.name.lower() == 'f120_id' for column in tree.args['where'].find_all(exp.Column)))
        self.assertEqual(lab.parameters_for('purchase-history', {'customerNit': ' FICTICIO '}), ['FICTICIO'])
        for params in [{'customerNit': 'FICTICIO', 'itemId': 1}, {'customerNit': 'FICTICIO', 'top': 20}, {}, [], {'customerNit': ''}]:
            with self.assertRaises(lab.LabError):
                lab.parameters_for('purchase-history', params)

    def history_result(self):
        row = {'customerNit': 'FICTICIO', 'itemId': 1, 'idExt1': '01', 'extension1': 'Color ficticio',
               'idExt2': None, 'extension2': None, 'quantityClass511': Decimal('2.5'),
               'quantityClass517': Decimal('-1'), 'lastDateClass511': datetime(2026, 11, 1)}
        return {'columns': list(row), 'rows': [row], 'truncated': False}

    def test_validates_many_items_without_collapsing_extensions(self):
        result = self.history_result()
        result['rows'] += [{**result['rows'][0], 'idExt1': '02'}, {**result['rows'][0], 'itemId': 2}]
        report = lab.validate_history(result, 'FICTICIO')
        self.assertTrue(report['technicalValidationPassed'])
        self.assertEqual(report['distinctItemCount'], 2)
        self.assertEqual(report['distinctVariantCount'], 3)
        self.assertFalse(report['candidateHistoryPublished'])
        self.assertNotIn('FICTICIO', json.dumps(report))

    def test_rejects_wrong_customer_duplicates_and_invalid_quantities(self):
        for field, value in [('customerNit', 'OTRO'), ('itemId', 0), ('idExt1', 10), ('quantityClass511', 0), ('quantityClass517', 'NaN'), ('lastDateClass511', None)]:
            result = self.history_result()
            result['rows'][0][field] = value
            report = lab.validate_history(result, 'FICTICIO')
            self.assertFalse(report['technicalValidationPassed'])
            self.assertEqual(report['invalidRowCount'], 1)
        result = self.history_result()
        result['rows'].append({**result['rows'][0], 'idExt1': ' 01 ', 'idExt2': ''})
        self.assertEqual(lab.validate_history(result, 'FICTICIO')['duplicateVariantCount'], 1)

    def test_truncated_history_or_missing_columns_cannot_pass_validation(self):
        result = self.history_result(); result['truncated'] = True
        self.assertFalse(lab.validate_history(result, 'FICTICIO')['technicalValidationPassed'])
        result = self.history_result(); result['columns'].remove('itemId')
        self.assertFalse(lab.validate_history(result, 'FICTICIO')['technicalValidationPassed'])
        result = self.history_result(); result['rows'] = []
        report = lab.validate_history(result, 'FICTICIO')
        self.assertTrue(report['technicalValidationPassed'])
        self.assertFalse(report['hasRows'])

    def test_history_can_fetch_beyond_500_in_one_query_and_detect_overflow(self):
        connection = Mock(); cursor = connection.cursor.return_value
        cursor.description = [('value',)]
        cursor.fetchmany.return_value = [(i,) for i in range(601)]
        result = lab.execute_select(Mock(return_value=connection), 'private', 'SELECT 1 AS value', [], 1000, max_rows=50000)
        self.assertEqual(len(result['rows']), 601)
        self.assertFalse(result['truncated'])
        self.assertEqual(sum(1 for call in cursor.execute.call_args_list if call.args[0].startswith('SELECT')), 1)
        with self.assertRaises(lab.LabError):
            lab.execute_select(Mock(), 'private', 'SELECT 1', [], 1000)
        with self.assertRaises(lab.LabError):
            lab.execute_select(Mock(), 'private', 'SELECT 1', [], 50001, max_rows=50000)

    def test_control_detects_inflated_quantities_missing_variants_or_wrong_customer(self):
        history = self.history_result()
        row = {'variantCount': 1, 'itemCount': 1, 'quantityClass511': '2.5', 'quantityClass517': '-1', 'lastDateClass511': '2026-11-01T00:00:00'}
        control = {'rows': [row], 'truncated': False}
        self.assertTrue(lab.compare_history_control(history, control, 'FICTICIO')['allChecksPassed'])
        for field, value in [('variantCount', 2), ('itemCount', 2), ('quantityClass511', '5.0'), ('quantityClass517', '-2'), ('lastDateClass511', '2026-10-01T00:00:00')]:
            self.assertFalse(lab.compare_history_control(history, {'rows': [{**row, field: value}], 'truncated': False}, 'FICTICIO')['allChecksPassed'])
        self.assertFalse(lab.compare_history_control(history, control, 'OTRO')['allChecksPassed'])
        history['truncated'] = True
        self.assertFalse(lab.compare_history_control(history, control, 'FICTICIO')['allChecksPassed'])


if __name__ == '__main__':
    unittest.main()
