# Information model

How resources, information, flows, connections and apis behave, and what happens to the rest when one of them changes. What the words mean is in `GLOSSARY.md`, what is wrong with information in `docs/problems.md`, and where the code is in `docs/code-map.md`.

## Resources and sections

- **What a type can hold and send** is in the type and role tables (`resource.type.ts`). A child only stores its parent; the section it is in follows from its type.
- **A data section is identified by its resource and its name**: `{ resourceId, dataSection }`. It has no id of its own.
- **Tables and files store information once**: what arrives from several places shares one entry. Tables only hold fields, so an object added to a table by hand becomes its fields. A table holds an object when it has a column for each field of it.
- **Nothing is added or moved by hand in what an external element receives.** Only a flow brings something there, but an entry can be linked again or removed by hand.
- **Removing a resource**:
  - One that can stand on its own is refused while it is connected, or while it holds resources that can stand on their own (a server with applications).
  - Everything else goes with it: its children, apis, connections and flows. Information that had it as its source has no source any more.

## Information in a data section

- **An object that is added by hand** comes with everything in its definition, without the parts that are left out.
- **An entry is `{ entryId, kind, informationId, parentEntryId }`.** `parentEntryId` is the object entry it sits in, or null when it is loose.
- **Putting something in an object entry adds it to the definition** of the object, but not to the other places that have the object.
- **Something can only leave a definition** when no data section or api has it in that object any more.
- **A field or object can only be deleted** when nothing uses it any more: no flow, data section, api or object.
- **Removing an entry** removes the flows into and out of it, and everything in it when it is an object.
- **Moving an entry into or out of an object** keeps its flows. The places it flows to do not change.

## Sources

- **An application, table, file or external element can be a source.** A database or file location cannot: its tables and files can.
- **Choosing a source gives that resource the information** in its sending data section, when it is not there yet. It stays there when the source changes later.

## Connections

- **The ends of a connection never change.** A connection to somewhere else is a new one. Its kind can change, such as an `unknown` one that is filled in later, and what goes through it stays. This is refused when something that goes through it cannot go through the new kind.
- **Connecting two resources without choosing how** gives a `database` or `file` connection when one of them is a database or file location, and otherwise `undecided`.
- **There is one connection per kind and direction**, and one per api. Three apis between two applications are three connections; a database that is read and written has two.
- **A database or file location is connected once**, and its tables and files are reached through it. From inside a file location, a script connects to a file directly.
- **`undecided` and `unknown` differ**: `undecided` means the kind is not chosen yet, and nothing can go through it. `unknown` means information does go there, but nobody knows how.
- **Removing a connection removes the flows through it.** When it was the last one in that direction, the two stay connected as `undecided`. Removing the connected resource from the list removes all connections in that direction.

## Flows

- **A flow goes from entry to entry**, for the same field or object at both ends. Fields and objects both have flows of their own.
- **Without a connection** a flow only goes from the input to the output of one resource, and from an application to its own endpoint.
- **Sending an object sends what is in it**: a flow for the object and one for each part, as far as the connection lets it through and without the parts that are left out. Sending it again sends only what is new.
- **Sending a field sends only that field**: `name` from Form arrives loose, without a flow of Form.
- **What goes along in an object moves and goes with it.** It cannot move to another connection on its own.
- **Moving to another connection** is refused when the api there does not carry everything (nothing is added to it), or when the same entry already goes there through it.
- **An entry goes to the same data section only once** through the same connection.
- **A flow arrives at an entry that nothing brings yet**, or else gets an entry of its own (except where information is stored once).
- **Removing a flow keeps the entries at both ends**, however it goes: by hand, with its connection, or because its api stops carrying it. When it goes because one end is removed, the entry at the other end stays.

## Repairing what nothing brings

Nothing is linked automatically: people choose it.

- **Link again** only makes a flow. Through an api that does not carry it yet, it is added to the api.
- **Comes from** gives the other end the field or object with everything in it, and the flows to the entries that are already here. An api it goes through gets it too. When the object around the entry already comes from there through the same connection, it goes into that object, otherwise it is loose. It goes one step back at a time and does not change sources.
- **Only an entry that nothing brings** can be linked again or come from somewhere, and the same information can only be picked once.
- **The request says which of the two the user saw.** When that is no longer right, it is refused, never done as the other one.

## Apis

- **An api belongs to an application or external element**, and only what that owner sends on can be added to it.
- **An api has its own list of entries.** Adding an object copies what its owner has in it at that moment, without the parts that are left out.
- **After that the list only changes by hand.** What the owner gets later is not added by itself, and what the owner no longer has stays, with an error.
- **Only what the api carries can flow through it.** Removing something from the api removes those flows.
