# Actions that change several things run in a transaction, so MongoDB must be a replica set

One action, such as sending several picks or removing a connected resource, changes resources, flows, connections and apis together. We run each action in a MongoDB transaction, so it happens completely or not at all. MongoDB only allows transactions on a replica set, so every database the app connects to has to be one: Atlas always is, a plain local MongoDB is not until it is started as one, and the tests start an in-memory replica set.

## Considered Options

- **Check first, undo on failure**: works on any MongoDB, but the undo can fail as well, and every action needs undo code of its own. "Comes from" worked this way and could leave a connection with a way chosen and nothing on it.
- **A request per change from the browser**: how it was. An action could stop halfway, with a part of it saved.
