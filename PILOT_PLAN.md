# Plan

Work through the steps in order and tick items off as they are done. Finished steps are not repeated here; they are in the git history. The earlier, longer plan (permissions, the pilot itself, the parked work) is in commit `fc6071b`, and the steps up to and including how information is handled (step 8) end at commit `624569e`.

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

### Apis

- **An api is what an application or external element publishes**, not a resource: in the information chain it is the arrow. It has its own list of entries (`information` on the api)
- **Adding an object copies what is in it at that moment**, without the parts that are left out. After that it only changes by hand: what the owner gets later is offered in the object, what the owner no longer has stays, with a warning
- **A flow through an api connection is only for what the api carries**, and sending an object through it only sends the parts the api carries. Removing something from the api removes those flows

### How problems are shown

One scheme everywhere, worked out in one place (`informationNotes.service.ts` for data sections), so the details and the canvas never disagree:
- **Red (error)**: broken. It does not get here the way it should (nothing brings it from its source, or an api that does not send it), or an api lists what its owner no longer has
- **Yellow (warning)**: worth a look. Nothing uses it, or it has no source. What an external element provides only gets these two: nothing can flow into it, so nothing has to bring it
- **Grey italic**: only shown for context, e.g. what is already there in a picker
- A note on something in an object also shows on the object. Resources drawn as rows inside an application (scripts, endpoints) have no colour for now

### Where information is handled

Check all of these when changing how information works:
- Shared parts:
  - `InformationTree.vue`: every tree of information. `InformationTreePicker.vue`: every picker of existing information, with what it shows made by `informationPicking.service.ts`
  - `InformationRows.vue`: the tree of a data section, with removing, linking again, making something new in an object, and putting in or taking out. Used by the input, output, contains, uses, receives and provides sections (in receives only removing and linking again)
  - `InformationEditor.vue`: a tree with a picker, for what goes through a connection (`ConnectedResourcesSection.vue` in `InformationFlowsSection.vue`) and what an object contains (`DataCatalogueCard.vue`). In Receives from the picker has a second group (`PickGroup`): what is already here that nothing brings, linked again when the other end has it, otherwise it comes from there (`flowRepair.service.ts`)
  - `CarriedInformationEditor.vue`: what an api carries (in `ApisSection.vue`)
  - `NewInformationRow.vue`: new information in a data section, an object, an external element or a definition
- Using the picker: `OutputSection.vue` (forwarding from the input), `UsesSection.vue` (an endpoint), `ExternalDetails.vue` (what an external element provides)
- Only showing: `EdgeConnectionsDetail.vue` (what goes through a connection, and on an api connection the rest of what the api carries, yellow)
- Elsewhere: `DataCatalogueCard.vue` (definition, deleting, source), `ApplicationNode.vue` with `NodeInformationItem.vue` (dragging and warnings on the canvas), `ExternalNode.vue` (warnings on the canvas), the information chain (`informationChain.service.ts`) and the canvas search (`canvas.projection.ts`). Those two treat a table as holding an object when it has a column for each field of the object

## Step 9: Clean up the models

Small, and best done before passing information backwards, since that adds to how sources and entries are used. The environment is cleared afterwards.

- [x] Remove `models/information/resourceField.model.ts`: nothing uses it
- [x] Remove `entityType` from `ViewNode`: it is written when a resource is made, but never read, and its values are from before scripts, tables and endpoints were their own types (`'component'`)
- [x] Make the source of a field or object only `{ resourceId }`: `resourceType` can be looked up, and `componentId` is from before files were resources (a file is stored as its file location plus the file). Touches `informationSource.service.ts`, the source routes, the data catalogue, the information chain and the "Nothing brings it here" note
- [x] `Api.applicationId` is the owner, which can also be an external element: renamed to `ownerId` (and `getApplicationApis` to `getOwnerApis`), its type matches `required` (was `ObjectId | null`)
- Kept on purpose: `createdBy` on an environment and `addedBy` on a member are written but never read; they say who did it, which will be wanted for permissions

## Step 10: Passing information backwards

Now the input of App B can be filled in first, and only later it turns out that App A sends it. The field or object then has to be made again in the output of App A, which gives it another id, and linking again does not connect the two. Wanted: from App B, say that App A sends it. App A then gets the same field or object (an object with what is in it), with a flow to the entry App B already has.

Decided (2026-12-23):
- **Only on entries that nothing brings.** It only adds, it never replaces a flow that is there (replacing: see Later)
- **One step back at a time.** App A's output then has its own "Nothing brings it here", so the chain is filled in further from there
- **Sources are not touched**, also not when the entry has "No source". Setting a source stays where it is now, not in this menu
- **Only resources that are already connected** are offered on the entry (plus the input of the same resource for an output, the application's output for an endpoint). A new connection is made in Receives from (point 3)
- **An object goes with everything in it**, also the parts that already arrive at App B another way. Those parts get a second flow into the entry App B already has: an entry can arrive from more than one place
- **Through an api, the api gets everything that was copied** (the user chose it on purpose, so "only by hand" still holds). Parts the api now carries that App A does not send on are fine as a warning for now
- **Linking again through an api adds to the api as well** (2026-12-23): App A already has `email` and is connected to App B through an api that does not carry it yet. "Already has it" offers it, and picking it adds `email` to the api (`carryPath`), in the object around it there. Only when linking an entry that is already there: Receives from and sending forward still refuse what the api does not carry
- **A connection without a chosen way** (`undecided`) offers App A's apis (the first fills the connection, as in Receives from) and always "unknown way", also when App A has apis: picking that makes the connection `unknown`. An `unknown` connection that is already there is offered like any other. It saves a step: without it the way has to be chosen in Receives from first, and only then is App A offered on the entry
- **A part whose object already comes from App A** (`phone` in Form, but App A's Form has no `phone`): App A gets it in the Form entry that sends to App B, and on the api in its Form
- **A part whose object nothing brings** (`email` in Form): App A gets it loose, with a flow into the `email` in App B's Form. For the whole object, use the menu on the object
- **Merging two ids that are the same** (App A already has its own `email` with another id) is not part of this step: see Later

- [ ] 1. Backend, one operation "comes from": given an entry that nothing brings yet (the target) and a data section of another resource (or the same resource) that can send to it, with the connection between them:
  - Check the roles and the connection like any flow (`checkFlowEnds`, `checkFlowConnection`). An `undecided` connection is first given its way: the chosen api, or `unknown`
  - Copy the entry, and for an object everything in it there, into the sending data section, with the same ids. For a part whose object already comes from there, into that object entry; otherwise loose
  - Make the flows from the new entries to the entries that are already there, naming their `entryId`, also when such an entry already has a flow (do not use `getArrivalEntry`: it makes a new entry then)
  - Through an api: add what was copied to the api
- [x] 2. More than one flow into an entry in the frontend: `getArrivingFlow` becomes `getArrivingFlows` (`dataSectionInformation.service.ts`). The hint says "from App A and App C", the "through an API that does not send it" error is checked per flow, the origin follows each flow. An entry with several flows can for now only be removed as a whole
- [ ] 3. In the details: "Link again" becomes one dropdown "Where does it come from?", always a dropdown (also with one option), on an entry that nothing brings. Two groups: "Already has it" (linking again, as now) and "Could send it" (comes from), one line per place, e.g. "App A output (via api Orders)", "App A output (unknown way)"
- [x] 4. In Receives from: the picker for what App A sends also offers what App B already has that nothing brings, in its own group. When App A has it already, picking it links it again (2026-12-24)
- [ ] 5. Tests on a throwaway database: a field, an object with an object in it, a part that already arrives (gets a second flow), a part whose object already comes from the sender, a loose part, an api connection (added to the api), an `undecided` connection (becomes the api or `unknown`)

## Rare cases to check

Cases that seldom happen and are easy to break without noticing. Check them now and then, by hand or with a test.

- [ ] **Two connections the same way between the same two**: nothing in the backend (`createConnection`, `updateConnection`) refuses a second connection through the same api, or a second `unknown` or `undecided` one, from App A to App B. Two undecided ones each get their own options in the dropdown, with the same labels. The Receives from picker and the "Where does it come from?" dropdown do not offer a way that is already taken, so it only happens through the api directly
- [ ] **"Comes from" through an undecided connection that fails half way**: the connection goes back to `undecided`. Going back is refused when a flow is left on the connection; the original error is still reported, but the connection then keeps its new way with nothing on it

- [ ] **Two picks of the same information in the Receives from "comes from" group**: e.g. two loose `email` entries, or a loose `email` and an object with `email` in it. The first copies `email` into App A, after which the second can neither come from there nor be linked again (App A's `email` already sends to App B) and is skipped without a message

## Questions to the user (later)

Until these are built, the default is used without asking.

- [ ] Removing an object with fields or objects in it: ask whether what is in it is removed as well. Default: it is removed, with its flows
- [ ] Adding a field to an object that already flows on: ask whether it should go further down the chain. Default: it is only added at that place (and on an api only on the api)

## Later

- [ ] **Deleting**: write down what happens when each thing is removed (a resource with its children and flows, information from a data section or an api, a connection, an api). From that: a confirm that lists what will be affected, and deletes that are done completely or not at all (MongoDB transactions need a replica set; otherwise a cleanup check)
- [ ] **Editing connections in the connection card again**: how it goes, the description, removing it or what goes through it. They were taken out for now. Also: adding to the api from an api connection
- [ ] **Picking existing information without a flow** in an input or in what a table or file contains: now only new information can be made there, which gives a new id. An external element can already pick existing information
- [ ] **Written by and Read by as `InformationFlowsSection`** (`FileDetails.vue`): make the section work for resources reached through their parent (a file through its file location, a table through its database). The verbs per type (`isScript`) and which other ends are shown per connection (`isPerConnection`) should come from the type table
- [ ] **A warning about duplicate information** in one data section
- [ ] **Tests** for the rules in the type tables: `canFlow`, `receivesFromParent`, the flow paths and the notes
- [ ] **A resource of more than one type**: something like SharePoint is an application, but also holds files or lists
- [ ] **Replacing a flow with "comes from"**: "this actually comes from App A, not from App C". Now it is only offered on entries that nothing brings
- [ ] **Removing one flow of an entry that arrives from more than one place**: now the entry can only be removed as a whole
- [ ] **Merging two fields or objects that are the same**: made twice, so with two ids. One becomes the other in every data section, flow, api and object definition
- [ ] **How information arrives where it already is, still to be worked out**: flows go from entry to entry. `email` in App C's Form arrives with the Form from App A: two entries in App C (Form and `email` in it) and two flows. When App B also sends `email` to App C, does that go to the `email` entry in the Form (a second flow into it) or to an entry of its own? Sending forward now makes an entry of its own (`getArrivalEntry`), "comes from" will use the entry that is there. Make both directions follow one rule
- [ ] **Linking an object again through an api that does not carry it adds all of it**: the api gets the object with everything App A has in it (`addApiInformation`), not only what App B has in it or what goes through the flow. "Comes from" adds exactly what was copied. Decide whether linking again should add only what is sent, or ask what to add
- [ ] **Connections as dependencies**: does a flow between two resources keep its `connectionId`, or is it enough that they are connected? How do two tables in one database depend on each other (a view on a table)?
