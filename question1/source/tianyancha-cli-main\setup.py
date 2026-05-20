"""Legacy setup shim — modern config lives in pyproject.toml.

Provided so older pip versions (< 22) can still do `pip install -e .`.
"""
from setuptools import setup

if __name__ == "__main__":
    setup()
