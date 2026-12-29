The Python that runs in the CCNA Automation labs
================================================

These files are other people's work, copied here so that a lab loads nothing from another site.
A page only downloads them when someone chooses "Load Python".

  pyodide.mjs, pyodide.asm.mjs, pyodide.asm.wasm, pyodide-lock.json, python_stdlib.zip
      Pyodide 314.0.8, which is CPython 3.14.2 built for browsers.
      Pyodide: Mozilla Public License 2.0, in LICENSE-pyodide.txt. Source: https://github.com/pyodide/pyodide
      CPython: Python Software Foundation License, in LICENSE-python.txt. Source: https://github.com/python/cpython

  packages.zip
      Python packages from https://pypi.org: requests, the Meraki and Webex SDKs, PyYAML, xmltodict, and what they
      need. The files are unchanged, and the ones that a lab doesn't use are left out. Each package's licence is
      in its .dist-info folder inside the zip.

To use a newer version, put its files in a new folder named after the version, and change the path in
static/js/dev-python.js. Then run: mise run check
