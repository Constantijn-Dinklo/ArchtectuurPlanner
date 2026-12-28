# Architectuur Planner

Plans the architecture of an organisation: which resources there are, and how information goes from one to another.

## Connections and flows

**Connection**:
Says that one resource depends on another, in one direction. It can exist without any flows; when it is removed, the flows through it go too.
_Avoid_: link, relation

**Flow**:
One field or object going from one place to another. Between two resources it goes through a connection and cannot exist without it; inside one resource, and from an application to its own endpoint, there is no connection. Removing a flow leaves the connection and the information at both ends.
_Avoid_: relation, transfer

## Problems

**Problem**:
Something that is wrong with information at one place, or with the way it gets there. Every problem is an error or a warning. An object also has the problems of what is in it at that place.
_Avoid_: note, mark, break, issue

**Error**:
A problem that means something is broken: the plan contradicts itself, or information does not get where it should. Shown in red.
_Avoid_: broken, failure

**Warning**:
A problem that is worth a look, but does not mean that something is broken: the plan may just be unfinished. Shown in yellow.
_Avoid_: notice, hint
