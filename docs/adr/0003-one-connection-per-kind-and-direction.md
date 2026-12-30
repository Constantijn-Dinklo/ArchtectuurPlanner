# There is one connection per kind and direction

Two resources can have several connections: one for each kind, such as by hand, and one for each api. A flow then always goes through its own connection, without exceptions, and the backend sends connections as they are. Grouping them, such as "reads & writes" in one row, is up to the frontend.

## Considered Options

- **One connection per pair of resources, with its kinds and directions inside**: fewer connections, but each flow would also have to say which kind and direction it uses, and every rule would have to look inside the connection.
