"""Run all unit tests with socket operations denied in this interpreter."""
import sys
import unittest

def offline(event,args):
    if event.startswith("socket."):
        raise RuntimeError("network forbidden for local acceptance")

if __name__=="__main__":
    sys.addaudithook(offline)
    suite=unittest.defaultTestLoader.discover(".",pattern="test_*.py")
    passed=unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful()
    sys.exit(0 if passed else 1)
