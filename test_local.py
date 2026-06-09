from backend_test import WithLoveAPITester
import sys

tester = WithLoveAPITester("http://127.0.0.1:5000")
tests = [
    tester.test_root_endpoint,
    tester.test_health_check,
    tester.test_feature_info,
    tester.test_predict_all_parameters,
    tester.test_predict_low_risk,
    tester.test_predict_high_risk,
    tester.test_invalid_data,
    tester.test_chatgpt_integration
]

failed = False
for t in tests:
    try:
        success, _ = t()
        if not success:
            failed = True
    except Exception as e:
        print(f"Exception in {t.__name__}: {e}")
        failed = True

sys.exit(1 if failed else 0)
