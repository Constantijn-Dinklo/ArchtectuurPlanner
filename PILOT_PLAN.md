# Plan

Work through the steps in order and tick items off as they are done. Finished steps are not repeated here; they are in the git history. The earlier, longer plan (permissions, the pilot itself, the parked work) is in commit `fc6071b`, and the steps up to and including how information is handled (step 8) end at commit `624569e`. The steps after that (cleaning up the models, passing information backwards) end at commit `08b6aa2`; the numbering starts again at 1 from there. Step 1 of those (one module that judges what is wrong with information) is finished as well: see issue #14.

Steps 1 to 6 come from the architecture review of 2026-12-26, which has diagrams and the reasoning: `docs/architecture-review-2026-12-26.html`.

## The model

### Resources and sections

- **Resources** are made up of **sections**, as the type table says:
  - **Data sections** hold information: an application's `input` and `output`, a table's `contains`, an endpoint's `uses`, an external element's `provides` and `receives`
  - **Resource sections** hold other resources: an application's components (scripts) and endpoints, a database's tables, a file location's files
- **A section is identified by its resource and its name**: `{ resourceId, section }`. Data sections are stored in the resource (`information.<section>`); a child only stores its `parentId`
- **The role table** (`DATA_ROLES`) says what a data section allows: whether it sends or receives, what it receives from inside the resource (an `output` from the `input`) or from its parent (an endpoint from the application's `output`), and whether it holds information once (`oneEntryPerInformation`: a table or file)
- **Rules live in the type and role tables**, not in checks per type

### Information

- **A field is the identity of a piece of information**: `{ id, fieldName, source, sourceMethod }`. The `email` column in a table and `email` in a message built from it are the same field. Later: a type (integer, string, ...) and a repeated marker (a list)
- **An object groups fields and other objects**: `{ id, objectName, children: { kind, id }[] }`. Its definition is everything it has been given anywhere. It never contains itself, also not further down. There are no versions: a form that grows is the same object
- **A source is never set automatically**: people choose it on purpose
- **A data section holds entries**: `{ entryId, kind, informationId, parentEntryId }`. `parentEntryId` is the object entry it sits in, or null when it is loose. The same information can be in a section more than once, each time as its own entry (later: a warning about duplicates)
- **Putting something in an object entry adds it to the definition** of the object, and nowhere else. It can only be removed from the definition when no place (data section or api) has it in that object any more

### Flows

- **A flow connects an entry in one data section to an entry of the same field or object in another**: `{ kind, informationId, source: { resourceId, dataSection, entryId }, target: { ... }, connectionId }`. Fields and objects share one flow table. `connectionId` is null inside one resource (input to output) and between an application and its endpoints
- **Sending an object also sends what is in it**: a flow for the object and one for each part, as far as the connection lets it through. Parts can be left out when picking (`leaveOut`, only used while the flows are made). Sending it again sends only what is new
- **Sending a field only sends that field**: `name` from Form arrives loose, without a flow of Form
- **Removing a flow leaves the data sections alone**, however it goes (by hand, with its connection, because its api no longer carries it, or with the resource at the other end). For an object the flows of what is in it go too. The entries on both sides stay
- **Removing an entry removes its flows** into it and out of it, and stops there: the entries at the other ends stay. Removing an object entry by hand still removes what is in it, with the flows
- **Any entry can be removed by hand where it is**, also when a flow still brings it, in an input and in what an external element receives as well. It does not ask first. In what an external element receives nothing is added or moved by hand (`onlyFlowsAdd`), but an entry there can be linked again
- **A connection records that one resource depends on another.** A flow between two resources goes through one
- **Information without a flow can be linked again** from where it could come from (`flowRepair.service.ts`); nothing is linked by itself
- **An entry that nothing brings can be said to come from a place that does not have the information yet** ("comes from"): that place gets the same field or object, with everything in it, and a flow to the entry that is already there. It only adds, goes one step back at a time and never touches sources. Through an api, the api gets what was copied as well

### Apis

- **An api is what an application or external element publishes**, not a resource: in the information chain it is the arrow. It has its own list of entries (`information` on the api)
- **Adding an object copies what is in it at that moment**, without the parts that are left out. After that it only changes by hand: what the owner gets later is offered in the object, what the owner no longer has stays, with an error
- **A flow through an api connection is only for what the api carries**, and sending an object through it only sends the parts the api carries. Removing something from the api removes those flows

### How problems are shown

A **problem** is an **error** or a **warning** (`GLOSSARY.md`). The same problem at the same place has the same severity everywhere. One module, `informationProblems.service.ts`, decides which problems there are and how severe they are; the details, the canvas, the apis and the information chain only show them:
- **Error (red)**: something is broken. **Warning (yellow)**: it is worth a look
- **Grey italic** is no problem, only context: what is already there in a picker, or what an api carries that this receiver does not use but another one does

| Problem | Severity | Shown |
|---|---|---|
| Nothing brings it here, and its source is another resource | error | everywhere |
| Nothing brings it here, and it has no source | warning | everywhere; the chain also says it once at the top, the data catalogue on the card |
| Sent through an api that does not carry it | error | everywhere, also on the arrow |
| Nothing uses it (an output, or what an external element provides) | warning | everywhere |
| Not known yet how a connection works | warning | on the arrow, and at the connection in the details and the connection table; not on the information itself |
| No known information goes through a connection (of any kind) | warning | on the arrow, and at the connection in its details |
| The owner of the api no longer has it | error | on the api, in the details of the arrow, and on the arrow |
| Nobody uses it through any connection of the api | warning | on the api and in the details of the arrow; it does not colour the arrow |
| No connection uses the api | warning | once on the api, not on what is in it |
| The source does not have the information | error | in the chain only |
| A resource sends it on, but no longer has it | error | in the chain only |
| Not known how it gets from the source to a place that cannot receive it | warning | in the chain only |

- **A place shows all its problems**, in the colour of the worst. Each flow into an entry is judged on its own
- **An object** also has the problems of what is in it at that same place, at any depth, with the name of the part in front. Elsewhere the same object stays clean
- **What an external element provides** cannot be brought by a flow, so it only gets a warning: that it has no source, or that nothing uses it
- **An api** has the same problems on its card and in the details of an arrow through it
- **An arrow** has the colour of the worst problem on it, and its details list the same problems, with what to do about them
- **A step in the information chain** has the problems of its place in the details, with the name of the place in front. A step that stands for more than one data section (a script) has those of all of them. A table that holds an object by its columns only has the problems of those columns. What is wrong with what an api carries is not in the chain
- **Only the chain knows the whole route**, so it finds the last three problems of the table itself, with the severities of the module. One gap gives one message: where nothing brings it, or where a resource sends on what it no longer has, the error of that place says so, and the dashed arrow only shows where. Another place in the source itself gives no message. A chain is only broken when it has an error
- Resources drawn as rows (scripts, endpoints, tables, files) have no colour on the canvas for now

### Where information is handled

Check all of these when changing how information works:
- What is wrong with it: `informationProblems.service.ts` finds the problems and is the only place that sets a severity; the kinds are in `informationProblem.types.ts`. Everything below only shows them. The chain finds what only a whole route can have (`informationChain.service.ts`)
- Shared parts:
  - `InformationTree.vue`: every tree of information. `InformationTreePicker.vue`: every picker of existing information, with what it shows made by `informationPicking.service.ts`
  - `InformationRows.vue`: the tree of a data section, with removing, linking again, making something new in an object, and putting in or taking out. Used by the input, output, contains, uses, receives and provides sections (in receives only removing and linking again)
  - `InformationEditor.vue`: a tree with a picker, for what goes through a connection (`ConnectedResourcesSection.vue` in `InformationFlowsSection.vue`) and what an object contains (`DataCatalogueCard.vue`). In Receives from the picker has a second group (`PickGroup`): what is already here that nothing brings, linked again when the other end has it, otherwise it comes from there (`flowRepair.service.ts`)
  - `CarriedInformationEditor.vue`: what an api carries (in `ApisSection.vue`)
  - `NewInformationRow.vue`: new information in a data section, an object, an external element or a definition
- Using the picker: `OutputSection.vue` (forwarding from the input), `UsesSection.vue` (an endpoint), `ExternalDetails.vue` (what an external element provides)
- Only showing: `EdgeConnectionsDetail.vue` (what goes through a connection, and on an api connection the rest of what the api carries)
- Elsewhere: `DataCatalogueCard.vue` (definition, deleting, source), `ApplicationNode.vue` with `NodeInformationItem.vue` (dragging and problems on the canvas), `ExternalNode.vue` (problems on the canvas), `ConnectionEdge.vue` with `ConnectionProblems.vue` (problems of an arrow), `ApplicationBar.vue` (apis that no connection uses), `ViaConnection.vue`, `ConnectionsDetail.vue` and `ConnectionTable.vue` (a connection of which nobody knows yet how it works), the information chain (`informationChain.service.ts`) and the canvas search (`canvas.projection.ts`). Those two treat a table as holding an object when it has a column for each field of the object

## Step 2: One backend operation per user action

One click is now often a loop of requests in the browser, so it can stop halfway, and each caller has to know what to reload. Wanted: the backend takes the whole action in one request and one transaction, so it happens completely, or nothing changes and a message says why. One place in the frontend sends it, reloads and shows the message. Mostly `InformationFlowsSection.vue`, `informationFlow.store.ts`, `informationFlow.service.ts` and `connection.service.ts`.

Transactions need a replica set, which Atlas always is: see `docs/adr/0001-transactions-need-a-replica-set.md`. Other actions that take more than one request are in Later.

First:
- [x] 1. Transactions in the backend, and a replica set for the tests (`test/setup/database.ts`). A route runs its operation with `runInTransaction` (`config/transaction.ts`)

The operations:
- [x] 2. **Remove a table or file from the section**: the flows between this resource and that table or file go, in this direction. The connection stays, and so do the flows of the table or file with other resources
- [x] 3. **Remove a way** (a connection between applications, external elements or scripts): the connection goes with its flows. When it was the last one, the two stay connected as `undecided`
- [x] 4. **Remove a connected resource**: all connections from the one to the other go, with their flows. The other direction stays
- [x] 5. **Send everything that was picked in one go**, both groups of the picker together. When one pick is refused nothing is sent, and the message names it. Both go in one request (`sendPicks`)
  - The same information twice among what is "already here" (a loose `email`, and an `email` in a Form) is refused with a message, no longer skipped
  - What is already here is either **linked again** (the other end has the information already, only a flow is made) or **comes from** there (the information is added to the other end). The picker shows for each one which of the two it is, and the request says it too. When that is no longer right, because someone else changed it in the meantime, it is refused
- [x] 6. **Move to another connection**: an object with what goes along in it, which never moves on its own. Refused when the api does not carry it, and when the same flow is already there. Linking again keeps adding to the api
- [x] 7. **Remove an item from the list**: all flows it stands for
- [x] 8. **"Comes from"** does the same as before, but in a transaction: the code that undid it by hand is gone

For 2, 3, 4 and 7: what is already gone counts as removed, and is not an error.

The frontend:
- [x] 9. One place that sends an action (`action.store.ts`), and afterwards always reloads the resources, flows, connections and apis, also after a refusal, and shows why something was refused. "Comes from" uses it; each operation above starts using it when it is built
- [x] 10. **Never an error while the backend is still working**: a request that changes something has no time limit (only reading has one, in `helpers/axios.ts`), and the screen shows that it is busy. When the network drops nobody knows whether it was saved: say that, not that it failed, and reload to show what is there
- [x] 11. The picker stays open until the backend agrees, so the picks are kept after a refusal.

And:
- [ ] 12. HTTP tests for each operation, also for a refused one: nothing has changed then
- [x] 13. Take out what this solves: the last rare case (two picks of the same information)

## Step 3: Entries and flow records, each with one owner

In the backend, `informationFlow`, `resource`, `api` and `connection` (services) import each other in a cycle, and several of them read or delete flow records. Wanted: imports that go one way.

- [ ] 1. First decide the open question about `getArrivalEntry` (Later: "How information arrives where it already is"): one rule for both directions
- [ ] 2. Move the entry tree (children, what is within, path, copy) to a module without database work, with tests that need no MongoDB
- [ ] 3. Let one module own all flow records: what goes along with a flow, and what must go when something else goes
- [ ] 4. Let `resource`, `connection` and `api` use that module, without imports back. The existing HTTP tests should keep passing unchanged, apart from what 1 changes

## Step 4: "Where can this come from, and which way?" in one place

The rules for places and ways are spread over `InformationFlowsSection.vue`, `flowRepair.service.ts`, `informationSource.service.ts`, `connectionParts.service.ts` and `part.service.ts`, so following one pick means reading all of them. Best done after Step 2.

- [ ] 1. One module that says which places can send something and which ways are free, and carries out the chosen one
- [ ] 2. `InformationFlowsSection.vue` only shows what the module offers
- [ ] 3. Move the checks per type (`isScript`, `isPerConnection`) to the type table. Do this together with "Written by and Read by as `InformationFlowsSection`" (Later)
- [ ] 4. Tests: a way that is not valid, or already taken, is never offered

## Step 5: The type and role tables, once

The rules are in both `backend/src/types/` (`resource.type.ts`, `connection.type.ts`) and `frontend/src/types/` (`resource.type.ts`, `connection.types.ts`). They are kept equal by hand, and nothing checks that they are. The review found no differences in the rules.

- [ ] 1. A test that compares the tables of both sides: cheap, and useful right away
- [ ] 2. Decide whether one shared module is worth it: the two packages build separately (CommonJS and ESM)
- [ ] 3. If so: put the tables, and the questions answered from them (what can flow, what can connect), in the shared module. Labels and icons stay in the frontend
- [ ] 4. Tests for the rules in the tables, without a database (Later: "Tests")

## Step 6: One canvas projection, with layout and search inside

`CanvasView.vue` creates the canvas projection twice, once for the nodes and once for the edges, so the nodes and the layout are worked out twice. The rule for when a table holds an object is in both `canvas.projection.ts` and `informationChain.service.ts`. This is the least certain step: whether the double work is noticeable was not measured.

- [ ] 1. Use one projection in `CanvasView.vue`: a two-line change, worth doing anyway
- [ ] 2. One answer to "who holds this information", shared by the canvas search and the information chain
- [ ] 3. Decide whether the rest is worth it: the table layout and the search as separate parts inside the projection, each with its own tests

## Rare cases to check

Cases that seldom happen and are easy to break without noticing. Check them now and then, by hand or with a test.

- [ ] **Two connections the same way between the same two**: nothing in the backend (`createConnection`, `updateConnection`) refuses a second connection through the same api, or a second `unknown` or `undecided` one, from App A to App B. Two undecided ones each get their own options in the dropdown, with the same labels. The Receives from picker and the "Where does it come from?" dropdown do not offer a way that is already taken, so it only happens through the api directly
- [ ] **Two people remove the last two ways between the same two at the same moment**: each action still sees the way the other one removes, so neither makes the `undecided` connection, and the two are no longer connected
- [ ] **Something in an object is one level higher or lower at the receiver**: e.g. App A sends a Form with an Address with `street`, and in App B `street` is moved out of Address, into Form. Moving Form to another connection takes `street` along, but `street` has a dropdown of its own as well, so it can still go through another connection than Form. "Goes along in an object" is decided in two ways: by the objects directly around both ends (`getFlowPath`, and `getCarryingFlow` in the frontend), and by everything in the object (`getContentFlows`)
- [ ] **Linking an object again when the other end does not have everything in it**: e.g. App B has a Form with `email` and `age` that nothing brings, and App A has a Form with only `email`. Ticking Form ("link again") in the Receives from picker shows `age` ticked along, but only Form and `email` are linked: `age` stays without a flow, without a message. It can be picked on its own afterwards, as "comes from" (`takenAlong` in `InformationTreePicker.vue`, `sendContents` in the backend)
- [ ] **The database drops while an action is being saved**: the routes answer every error with a 400, also one of the database itself. The screen then shows it as refused, while it may have been saved. An error that is not a refusal should be a 500: the frontend already says of those that it is not known

## Questions to the user (later)

Until these are built, the default is used without asking.

- [ ] Removing an object with fields or objects in it: ask whether what is in it is removed as well. Default: it is removed, with its flows
- [ ] Adding a field to an object that already flows on: ask whether it should go further down the chain. Default: it is only added at that place (and on an api only on the api)

## Later

- [ ] **Rename source to origin**: "source" is used both for where information originates and for the start of a flow or connection. Only the first becomes "origin", in the glossary, the code, the database and the screen
- [ ] **Deleting**: write down what happens when each thing is removed (a resource with its children and flows, information from a data section or an api, a connection, an api). From that: a confirm that lists what will be affected, and deletes that are done completely or not at all (in a transaction, like the operations of Step 2)
- [ ] **Other actions that take more than one request**: the same problem as Step 2, so they can stop halfway. Give each one backend operation, the same way as there:
  - Dragging information into or out of an object on the canvas, when the item stands for more than one entry (`drop` and `dropOutside` in `informationDrag.service.ts`)
  - Picking several into an output from the input, or into what an endpoint uses (`addPicked` in `dataSectionInformation.service.ts`)
  - Picking several into what an api carries (`add` in `CarriedInformationEditor.vue`)
  - Picking several into the definition of an object (`addPicked` in `DataCatalogueCard.vue`)
  - Making a new table or file and connecting to it (`createPart` in `ConnectedResourcesSection.vue`): when connecting fails, the new table or file stays
  - Replacing a resource on a server (`replaceEntity` in `ServerBar.vue`): the old one is taken off first, so when the second request fails the server is left without it and without the new one
- [ ] **Removing information from its own source**: now the source stays set, and the chain gives the error that the source does not have it. Decide whether to refuse it, ask first, or clear the source
- [ ] **Editing connections in the connection card again**: how it goes, the description, removing it or what goes through it. They were taken out for now. Also: adding to the api from an api connection
- [ ] **Picking existing information without a flow** in an input or in what a table or file contains: now only new information can be made there, which gives a new id. An external element can already pick existing information
- [ ] **Written by and Read by as `InformationFlowsSection`** (`FileDetails.vue`): make the section work for resources reached through their parent (a file through its file location, a table through its database). The verbs per type (`isScript`) and which other ends are shown per connection (`isPerConnection`) should come from the type table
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
- [ ] **Connections as dependencies**: does a flow between two resources keep its `connectionId`, or is it enough that they are connected? How do two tables in one database depend on each other (a view on a table)?
