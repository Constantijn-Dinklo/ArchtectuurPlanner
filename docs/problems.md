# Problems

Which problems information can have, how severe they are and where they show. What a problem, error and warning are is in `GLOSSARY.md`. The same problem at the same place has the same severity everywhere.

| Problem | Kind in the code | Severity | Shown |
|---|---|---|---|
| Nothing brings it here, and its source is another resource | `notBrought` | error | everywhere |
| Nothing brings it here, and it has no source | `noSource` | warning | everywhere; the chain also says it once at the top, the data catalogue on the card |
| Sent through an api that does not carry it | `notCarried` | error | everywhere, also on the arrow |
| Nothing uses it (an output, or what an external element provides) | `notUsed` | warning | everywhere |
| Not known yet how a connection works | `unknownKind` | warning | on the arrow, and at the connection in the details and the connection table; not on the information itself |
| No known information goes through a connection (of any kind) | `nothingSent` | warning | on the arrow, and at the connection in its details |
| The owner of the api no longer has it | `notAtOwner` | error | on the api, in the details of the arrow, and on the arrow |
| Nobody uses it through any connection of the api | `notUsedInApi` | warning | on the api and in the details of the arrow; it does not colour the arrow |
| No connection uses the api | `unusedApi` | warning | once on the api, not on what is in it |
| The source does not have the information | `sourceNotHeld` | error | in the chain only |
| A resource sends it on, but no longer has it | `sourceMissing` | error | in the chain only |
| Not known how it gets from the source to a place that cannot receive it | `notConnected` | warning | in the chain only |

Errors are red and warnings are yellow. Grey italic is no problem, only context: what is already there in a picker, or what an api carries that this receiver does not use but another one does.

## Per place

- **A place shows all its problems**, in the colour of the worst. Each flow into an entry is judged on its own.
- **An object** also has the problems of what is in it at that same place, at any depth, with the name of the part in front. Elsewhere the same object stays clean.
- **What an external element provides** cannot be brought by a flow, so it only gets a warning: that it has no source, or that nothing uses it.
- **An api** has the same problems on its card and in the details of an arrow through it.
- **An arrow** has the colour of the worst problem on it. Its details list the same problems, with what to do about them.
- **Resources drawn as rows** (scripts, endpoints, tables, files) have no colour on the canvas.

## In the information chain

- **A step** has the problems of its place in the details, with the name of the place in front. A step that stands for more than one data section (a script) has those of all of them.
- **A table that holds an object by its columns** only has the problems of those columns.
- **What is wrong with what an api carries** is not in the chain.
- **Only the chain knows the whole route**, so it finds the last three problems of the table itself.
- **One gap gives one message.** Where nothing brings it, or where a resource sends on what it no longer has, the error of that place says so, and the dashed arrow only shows where. Another place in the source itself gives no message.
- **A chain is only broken when it has an error.**
