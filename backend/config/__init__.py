"""PyMySQL stands in for the mysqlclient C extension.

Django only supports mysqlclient officially, but it needs no compiler toolchain
this way — and the DSN, driver and connection semantics then match what the
existing backend already uses against the same database.
"""

import pymysql

pymysql.install_as_MySQLdb()
