"""API layer — thin wrappers around raw endpoints.

Each submodule returns the `data` portion of the TYC response envelope on
success, or raises a subclass of TycError on failure. The HTTP client handles
envelope parsing and error classification; wrappers just marshal params.
"""
