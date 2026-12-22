import unittest
from sqlglot import exp
import lab


class CatalogStatusTests(unittest.TestCase):
    def test_query_is_read_only_without_order_or_sales_dependencies(self):
        tree = lab.validate_select(lab.QUERIES['catalog-make-to-stock'].read_text(encoding='utf-8'))
        tables = {node.name.lower() for node in tree.find_all(exp.Table)}
        self.assertEqual(tables - {'itemStates'.lower()}, {'v121', 't753_mm_movto_entidad_columna', 't741_mm_maestro_detalle'})
        self.assertEqual(len(list(tree.find_all(exp.Placeholder))), 1)

    def test_parameter_does_not_require_customer_documents_dates_or_top(self):
        self.assertEqual(lab.parameters_for('catalog-make-to-stock', {'itemId': 38321}), [38321])
        for values in ({}, {'itemId': True}, {'itemId': 0}, {'itemId': '38321'}, {'itemId': 1, 'top': 20}):
            with self.assertRaises(lab.LabError):
                lab.parameters_for('catalog-make-to-stock', values)

    def test_excludes_conflicting_states_and_separates_active_flag(self):
        sql = lab.QUERIES['catalog-make-to-stock'].read_text(encoding='utf-8')
        tree = lab.validate_select(sql)
        filters = ' '.join(node.sql(dialect='tsql') for node in tree.find_all(exp.Where))
        self.assertIn("S.statusCode = 'ESTADO 1'", filters)
        self.assertIn('S.statusCount = 1', filters)
        self.assertIn('S.f741_rowid_maestro = 3', filters)
        self.assertNotIn('v121_estado_item_ext', filters)


if __name__ == '__main__':
    unittest.main()
