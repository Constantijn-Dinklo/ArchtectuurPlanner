# Fields and objects both have flows of their own

An object can be sent while nobody knows yet what is in it, and following the route of an object has to be a simple lookup. So an object has a flow of its own, next to one for each part that goes along, in one table with the flows of fields. The cost is that the flows of the parts have to move and go together with the flow of their object.

## Considered Options

- **Only fields flow, with the path of the objects around them**: no flows to keep together, but an empty object cannot flow, and the route of an object has to be worked out from its fields.
