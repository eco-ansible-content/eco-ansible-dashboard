import unittest

from scripts.core_support import core_support_result


class CoreSupportTests(unittest.TestCase):
    def test_ranges_that_exclude_older_stable_core_versions_pass(self):
        for value in ('>=2.16.0', '>=2.18', '>=2.16,<2.20', '==2.16.*', '~=2.16',
                      '>=2.15,!=2.15.*', '>=2.16,!=2.16.0', '>=2.16,!=2.*'):
            with self.subTest(value=value):
                self.assertEqual(core_support_result(value)[0], 'pass')

    def test_any_admitted_older_version_fails_even_if_newer_versions_are_also_admitted(self):
        for value in ('>=2.9', '>=2.15,<2.20', '>2.15.999', '<2.20', '!=2.15', '*', '==2.15.*'):
            with self.subTest(value=value):
                self.assertEqual(core_support_result(value)[0], 'fail')

    def test_contradictory_ranges_do_not_pass_by_vacuous_subset(self):
        for value in ('>=2.16,<2.16', '==2.16,!=2.16', '>=2.16,<3,!=2.*'):
            self.assertEqual(core_support_result(value)[0], 'fail')

    def test_missing_and_unresolvable_declarations_are_distinguished(self):
        for value in (None, '', ' '):
            self.assertEqual(core_support_result(value)[0], 'fail')
        for value in ('invalid', '===custom', '>=2.16rc1', '>=2.16.dev1', '${{ inputs.core }}', {'range': '>=2.16'}):
            self.assertEqual(core_support_result(value)[0], 'unknown')
