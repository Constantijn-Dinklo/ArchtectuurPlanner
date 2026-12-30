# Access

Who can log in, and what they can see and change.

## Environments

- **An environment is one architecture**: every resource, field, object, connection, flow, api and view belongs to one.
- **An environment is owned by one organisation.** Every user of that organisation has access to it. Users of other organisations, such as consultants, only have access as a member.
- **A request for architecture data says which environment it works in**, in the `X-Environment-Id` header. The backend checks the access for every request. The routes for the environments themselves don't need the header.

## Roles

- **In the organisation**: `admin` or `member`. An admin manages the users and is admin in every environment of the organisation, so that role cannot be changed per environment.
- **In an environment**: `admin`, `editor` or `viewer`. A user of the owning organisation without a role there counts as editor. A viewer can only read: every other request is refused.
- **An organisation always has an active admin**: the last one cannot become a member or be removed.

## Users

- **There is no public signup.** An admin adds users to their own organisation, as members.
- **Removing a user makes them inactive**: they cannot log in, but keep their roles, and an admin can bring them back.
- **Only an inactive user can be deleted.** They are then invisible for everyone, but still in the database.
- **Nobody can remove themselves.**
- **A login ends after 4 hours without a request.** A user who is removed is logged out at once.
