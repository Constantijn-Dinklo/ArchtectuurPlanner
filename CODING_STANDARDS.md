# Coding standards

How code is written in this repo. What the words of the domain mean is in `GLOSSARY.md`.

## Naming

Never only `source` or `target`: the name says what is at that end.

- **Resources**: `sourceResource` and `targetResource`, e.g. the ends of a connection.
- **Data sections of a resource**, with or without an entry in them: `sourceInformationSection` and `targetInformationSection`, e.g. the ends of a flow.

## Where rules live

- **What a type of resource, data section or connection allows** is in the tables in `resource.type.ts` and `connection.type.ts` / `connection.types.ts`. Ask the table; don't check for a type or kind in the code that uses it.
- **The backend and the frontend each have these tables.** Change a rule in both: nothing checks that they are equal.
- **Which problems there are and how severe they are** is decided in `informationProblems.service.ts`. Everything else only shows them. The one exception is a problem that only a whole information chain can have: `informationChain.service.ts` finds it, and takes the severity from `getSeverity`.

## Database

- **Every query on architecture data filters on `environmentId`** of the user, so data of another environment is never read or changed. An id from a request is not enough.
- **Inside `runInTransaction`**:
  - Start it once, in the route, around the whole action.
  - Run database calls one after another, not with `Promise.all`.
  - Use the mongoose models, not `Model.collection`: the native collection is not part of the transaction.
  - Do nothing outside the database: MongoDB can run the operation again.

## User actions

- **One user action is one request**, never a loop of requests in the browser. The route runs it in one transaction with `runInTransaction`, so it happens completely or not at all (`docs/adr/0001-transactions-need-a-replica-set.md`).
- **When a part of an action is refused, nothing is saved**, and the message says which part and why.
- **Removing what is already gone** is not an error: it counts as removed.
- **The frontend sends an action through `run` in `action.store.ts`**, which reloads the data and shows the message. Callers don't do that themselves.
- **A request that changes something has no time limit.** When no answer comes, say that it is not known whether it was saved, not that it failed.

## Frontend

- **A change reloads what it can affect itself**, through `action.store.ts` or `refresh.ts`, never from a watcher: a watcher on data that depends on what it fetches keeps fetching.
- **Text on the canvas** uses the sizes in `canvasType.css`. Change a size there, not in a node.

## Comments

- **Only write a comment when the code would look wrong, or a reasonable change would break it, without the comment**: a workaround, a hidden constraint, an order that matters. Say why, in one or two lines.
- **A field of an interface gets a comment when its name cannot say everything**: what null or undefined means, which of several things an id points to, or what a rule does. First try a better name; a field such as `label` needs nothing.
- **What the code does** follows from its names. When it needs explaining, choose better names or split it up.
- **How the app behaves** goes in `docs/`, what a word means in `GLOSSARY.md`, and why something was chosen in `docs/adr/`.
- **Dividers stay**: in a longer file, a line such as `// <-- Reading -->` above a group of functions shows what is where. So do short labels in a template or style, such as `<!-- Components -->` and `/* Header */`.
- **An exception**: `app.ts`, `middelware.ts`, `server.ts` and `routes/auth.ts` in the backend keep short comments that say what each part is for.
