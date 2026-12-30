# There is one connection per way and direction

Two applications linked by three apis have three connections, and a database that is read and written has two. A flow then always goes the way of its connection, without exceptions, and the backend sends connections as they are. Grouping them, such as "reads & writes" in one row, is up to the frontend.

## Considered Options

- **One connection per pair of resources, with its ways and directions inside**: fewer connections, but each flow would also have to say which way and direction it uses, and every rule would have to look inside the connection.
