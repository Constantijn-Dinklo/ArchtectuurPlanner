# An api has its own list of what it carries

An api can publish only a part of what its owner has, such as an object without some of its fields. So it has entries of its own, copied from its owner when they are added and only changed by hand after that. Where the api and its owner differ is shown as a problem and never corrected automatically.

## Considered Options

- **Follow the output of the owner**: always up to date, but it cannot leave something out, and what an api publishes would change without anyone choosing it.
- **Follow the definition of the object**: the definition is everything the object has anywhere, so an api would seem to carry what its owner does not have.
