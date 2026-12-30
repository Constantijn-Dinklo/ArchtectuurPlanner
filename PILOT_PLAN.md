# Plan

Work for the future, not what is being worked on now: that is in the GitHub issues. When work on something starts, make an issue for it and take it out of this file.

The first four parts are in the order to do them. They come from the architecture review of 2026-12-26, which has diagrams and the reasoning: `docs/architecture-review-2026-12-26.html`.

## Entries and flow records, each with one owner

In the backend, `informationFlow`, `resource`, `api` and `connection` (services) import each other in a cycle, and several of them read or delete flow records. Wanted: imports that go one way.

- [ ] 1. First decide the open question about `getArrivalEntry` (Later: "How information arrives where it already is"): one rule for both directions
- [ ] 2. Move the entry tree (children, what is within, path, copy) to a module without database work, with tests that need no MongoDB
- [ ] 3. Let one module own all flow records: what goes along with a flow, and what must go when something else goes
- [ ] 4. Let `resource`, `connection` and `api` use that module, without imports back. The existing HTTP tests should keep passing unchanged, apart from what 1 changes

## "Where can this come from, and through which connection?" in one place

The rules for places and kinds of connections are spread over `InformationFlowsSection.vue`, `flowRepair.service.ts`, `informationSource.service.ts`, `connectionParts.service.ts` and `part.service.ts`, so following one pick means reading all of them.

- [ ] 1. One module that says which places can send something and which kinds and apis are free, and carries out the chosen one
- [ ] 2. `InformationFlowsSection.vue` only shows what the module offers
- [ ] 3. Move the checks per type (`isScript`, `isPerConnection`) to the type table. Do this together with "The details per type of resource" (Later)
- [ ] 4. Tests: a kind or api that is not valid, or already taken, is never offered

## The type and role tables, once

The backend and the frontend each have these tables (`docs/code-map.md`), kept equal by hand. The review found no differences in the rules.

- [ ] 1. A test that compares the tables of both sides: cheap, and useful right away
- [ ] 2. Decide whether one shared module is worth it: the two packages build separately (CommonJS and ESM)
- [ ] 3. If so: put the tables, and the questions answered from them (what can flow, what can connect), in the shared module. Labels and icons stay in the frontend
- [ ] 4. Tests for the rules in the tables, without a database (Later: "Tests")

## One canvas projection, with layout and search inside

`CanvasView.vue` creates the canvas projection twice, once for the nodes and once for the edges, so the nodes and the layout are worked out twice. The rule for when a table holds an object is in two places as well (`docs/code-map.md`). This is the least certain step: whether the double work is noticeable was not measured.

- [ ] 1. Use one projection in `CanvasView.vue`: a two-line change, worth doing anyway
- [ ] 2. One answer to "who holds this information", shared by the canvas search and the information chain
- [ ] 3. Decide whether the rest is worth it: the table layout and the search as separate parts inside the projection, each with its own tests

## Questions to the user (later)

Until these are built, the default is used without asking.

- [ ] Removing an object with fields or objects in it: ask whether what is in it is removed as well. Default: it is removed, with its flows
- [ ] Adding a field to an object that already flows on: ask whether it should go further down the chain. Default: it is only added at that place (and on an api only on the api)

## Later

- [ ] **Rename source to origin**: "source" is used both for where information originates and for the start of a flow or connection. Only the first becomes "origin", in the glossary, the code, the database and the screen
- [ ] **Clearer names for fields that now need a comment**: only names in the code, nothing changes in the database or the requests. Take out the comments that are no longer needed afterwards
  - `PickNode.present` → `isAlreadyThere`
  - `Picked.into` → `intoObject`
  - `ResourceSectionRule.empty` → `emptyText`, as in `PartSpec`
  - `ArrowProblem.hint` → `solution`: `hint` means something else in the tree and the picker
  - `PartInfo.hostId` → `parentId`, as everywhere else
  - `CanvasComponentRow.held` → `heldInformation`
  - `systemLink` → `isSystemLink`
  - `standalone` → `canStandAlone`
  - `ConnectionPiece.sourceResourceId` and `targetResourceId` → `drawnFromId` and `drawnToId`: it can be the parent of what is connected
- [ ] **Deleting**: write down what happens when each thing is removed (a resource with its children and flows, information from a data section or an api, a connection, an api). From that: a confirm that lists what will be affected, and deletes that are done completely or not at all (in a transaction)
- [ ] **Other actions that take more than one request**: they can stop halfway. Give each one backend operation, as "User actions" in `CODING_STANDARDS.md` says:
  - Dragging information into or out of an object on the canvas, when the item stands for more than one entry (`drop` and `dropOutside` in `informationDrag.service.ts`)
  - Picking several into an output from the input, or into what an endpoint uses (`addPicked` in `dataSectionInformation.service.ts`)
  - Picking several into what an api carries (`add` in `CarriedInformationEditor.vue`)
  - Picking several into the definition of an object (`addPicked` in `DataCatalogueCard.vue`)
  - Making a new table or file and connecting to it (`createPart` in `ConnectedResourcesSection.vue`): when connecting fails, the new table or file stays
  - Replacing a resource on a server (`replaceEntity` in `ServerBar.vue`): the old one is taken off first, so when the second request fails the server is left without it and without the new one
- [ ] **Removing information from its own source**: now the source stays set, and the chain gives the error that the source does not have it. Decide whether to refuse it, ask first, or clear the source
- [ ] **Editing connections in the connection card again**: how it goes, the description, removing it or what goes through it. They were taken out for now. Also: adding to the api from an api connection
- [ ] **Picking existing information without a flow** in an input or in what a table or file contains: now only new information can be made there, which gives a new id. An external element can already pick existing information
- [ ] **The details per type of resource**: decide for each type which sections it has, and how people connect it and send information there. Now a table or file cannot be connected to another one on the screen. The verbs per type (`isScript`) and which other ends are shown per connection (`isPerConnection`) should come from the type table
- [ ] **New connections on the screen**: the connection table offers every resource, with only the targets that the type table allows. On the canvas, an arrow between two tables in one database, and between the rows of two files in one file location. No arrow between a resource and its parent, and those between servers are only the ones people made
- [ ] **A warning about duplicate information** in one data section
- [ ] **Colours on the canvas for scripts, endpoints, tables and files**: their problems are only in the details and the chain now
- [ ] **Who writes the text of a problem**: the module gives a standard text, but the chain puts the place in front and writes its own for what only it finds. Decide whether the module or each view writes it
- [ ] **The text on an arrow without the problems** (`ConnectionEdge.vue`): now `⚠ 1 API · 1 warning` or `✕ 1 API · error`. The colour and the details already say this, so only keep the symbol: `⚠ 1 API` and `✕ 1 API`. The symbol stays so that it does not depend on colour alone
- [ ] **Tests** for the rules in the type tables: `canFlow`, `receivesFromParent` and the flow paths
- [ ] **A resource of more than one type**: something like SharePoint is an application, but also holds files or lists
- [ ] **Replacing a flow with "comes from"**: "this actually comes from App A, not from App C". Now it is only offered on entries that nothing brings
- [ ] **Removing one flow of an entry that arrives from more than one place**: now the entry can only be removed as a whole
- [ ] **Merging two fields or objects that are the same**: made twice, so with two ids. One becomes the other in every data section, flow, api and object definition
- [ ] **How information arrives where it already is, still to be worked out**: flows go from entry to entry. `email` in App C's Form arrives with the Form from App A: two entries in App C (Form and `email` in it) and two flows. When App B also sends `email` to App C, does that go to the `email` entry in the Form (a second flow into it) or to an entry of its own? Sending forward now makes an entry of its own (`getArrivalEntry`), "comes from" will use the entry that is there. Make both directions follow one rule
- [ ] **Linking an object again through an api that does not carry it adds all of it**: the api gets the object with everything App A has in it (`addApiInformation`), not only what App B has in it or what goes through the flow. "Comes from" adds exactly what was copied. Decide whether linking again should add only what is sent, or ask what to add
- [ ] **Work out the connection kinds**: which there are and between which types. For example, two servers are now only `undecided`
