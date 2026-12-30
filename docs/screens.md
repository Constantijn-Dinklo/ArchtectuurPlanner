# Screens

How the canvas, the details and the information chain show the architecture. How it behaves underneath is in `docs/information-model.md`, and the colours of problems are in `docs/problems.md`.

## Canvas

- **Zooming changes the level of detail**: `application` shows only names, `database` also what is inside, and `detail` everything. At `detail` the connections fade until they are hovered or selected.
- **How a resource is drawn** is in its type table (`display`): a node of its own, a row inside the node of its parent (script, file, endpoint), or a card inside its database (table).
- **A database has the same size at every level**, so it stays in place while zooming. Its tables are placed automatically.
- **An external element is a black box**: only what goes in and out is shown.
- **The end of a connection is drawn at the closest visible level**: a script or file at its row, or at its parent while rows are hidden. A table never has arrows of its own: they go to its database.
- **All connections in one direction between the same two shown ends share an arrow.** A connection counts once per part it reaches: writing to two files counts as two.
- **A script that reads from or writes to its own parent** gets no arrow. It is listed in the opened row.
- **A solid line is a link between systems** (an api or database connection). Any other way is dashed, and `undecided` has no text on the arrow.
- **Searching** highlights the nodes that hold the information, also when something inside them does, and dims the rest.
- **Information that is in the same place more than once** is one item on the canvas.
- **Dragging information stays inside one resource**: into or out of an object, or from the input to the output. Dropping it outside the node takes it out of its object.

## Details

- **Receives from and Sends to** are the same section in two directions. For a script they are called Reads from and Writes to.
- **They have three levels**: the connected resource, its parts (a table, a file, or a way), and the information that goes through each.
- **Only existing information can be sent or received there.** New information is made in the input, output, contains or provides.
- **Picking an application, external element or script** connects the two as `undecided`, shown without a part. The first way that is chosen fills in that connection; every next way is a new one.
- **A table or file that is picked but has no information yet** is only kept while the panel shows this resource.
- **An unknown way can be filled in later.** It stays the same connection, so what goes through it stays.
- **The details of a database list its connections.** Reading and writing are two connections, shown as one row.
- **Deleting asks for a second click.**

## Picker

- **Ticking an object ticks everything in it.** Unticking a part leaves that part out.
- **Ticking a part of an object that is not ticked** picks that part on its own.
- **What is already there is ticked and cannot be unticked.** What is new in it can be picked, and goes in there.
- **"Already here"** is a group of its own in Receives from: what this resource has that nothing brings. An object ticked there is taken whole. The hint says whether it is linked again or comes from there.
- **The picker stays open until the picks are saved**, and keeps them when they are refused.

## Information chain

- **Only flows link the steps.** A place without a flow is a chain of its own, or gets a dashed arrow from the source.
- **An application has two steps**, its input and its output. A script is one step, and scripts, files and endpoints are shown inside their parent.
- **Information that is in a data section more than once** has a step for each.
- **The input of an application that is the source** is left out when nothing feeds it.
- **A table holds an object** when it has a column for each field of it.
