# A connection ends at the table or file itself

A connection goes between the two resources it is about, also when one of them is a table or file. So one rule is enough for everything: any two resources can be connected when the type table allows it, unless one is inside the other. A view can depend on a table, and an Excel file on one in another folder, also when it is not known yet which information goes there. The cost is that an application that uses ten tables has ten connections. The database or file location is still an end while the table or file is not known.

## Considered Options

- **Connect once to the database or file location, and reach what is inside through it**: how it was. Fewer connections, and one place for something like a connection string. But two files in different folders would be a connection between the folders, and which table or file is used was only known from the flows.
- **The same, but directly between two in the same database or file location**: makes views possible, but where a connection ends then depends on where the other end is.
- **Layers, with connections only inside one layer**: too static. A server is the only type that needs a limit, so the type table says per type what it can connect to.
