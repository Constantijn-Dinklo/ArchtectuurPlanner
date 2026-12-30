# Architectuur Planner

Plans the architecture of an organisation: which resources there are, and how information goes from one to another.

## Resources

**Resource**:
A part of the organisation's landscape: a server, application, script, endpoint, database, table, file location, file or external element. An **Api** is not a resource.
_Avoid_: node (only its drawing on the canvas)

**Data section**:
A place in a **Resource** that holds information, such as the input and output of an application or what a table contains.
_Avoid_: slot, data container

**Resource section**:
A place in a **Resource** that holds other resources, such as the tables of a database.
_Avoid_: resource container

**Api**:
What an application or external element publishes to send information through. It carries information of its own choosing, which can be less than its owner has.
_Avoid_: endpoint (a **Resource** inside an application)

## Information

**Field**:
One piece of information, such as `email`. It is the same field everywhere it is used: the column in a table and the value in a message built from it.
_Avoid_: attribute, property

**Object**:
A named group of **Fields** and other objects, such as a Form. It never contains itself, and it has no versions: a form that grows is the same object.
_Avoid_: entity, message

**Definition**:
Everything an **Object** consists of: all that it has been given at any place. One place can have only a part of it.

**Entry**:
One occurrence of a **Field** or **Object** in a **Data section** or **Api**, loose or inside the entry of an object. The same information can have several entries in one place.
_Avoid_: item, copy

**Source**:
The **Resource** where a **Field** or **Object** originates. There is at most one, and people always choose it themselves. Not the resource a **Flow** or **Connection** starts from.

**Information chain**:
The whole route of one **Field** or **Object**, from its **Source** through every place it goes to.
_Avoid_: lineage

## Connections and flows

**Connection**:
Says that one resource depends on another, in one direction. It can exist without any flows; when it is removed, the flows through it go too.
_Avoid_: link, relation

**Way**:
How information gets from one application, external element or script to another, in one direction: through an api, by hand, or not known yet. Each way is a **Connection** of its own, so two resources can have several; when none is chosen yet, they are connected as undecided.
_Avoid_: method, route, channel

**Flow**:
One field or object going from one place to another. Between two resources it goes through a connection and cannot exist without it; inside one resource, and from an application to its own endpoint, there is no connection. Removing a flow leaves the connection and the information at both ends.
_Avoid_: relation, transfer

**Link again**:
Making a new **Flow** to an **Entry** that nothing brings any more, from a place that already has the information.
_Avoid_: reconnect, repair

**Comes from**:
Saying that an **Entry** that nothing brings arrives from a place that does not have the information yet. That place gets the information, with a **Flow** to the entry.
_Avoid_: passing backwards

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
