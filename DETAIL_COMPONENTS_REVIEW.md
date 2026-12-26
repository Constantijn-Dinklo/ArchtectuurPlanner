# Detail components

How the detail panel in the right sidebar is put together. Each line shows a component and,
in square brackets, the condition under which it is rendered.

All files live in `frontend/src/components/details/`, except `RightSidebar.vue`
(`frontend/src/components/layout/`).

## Tree

```
RightSidebar.vue
└── DetailInfo.vue
    │
    ├── [resource selected, switch on type]
    │   │
    │   ├── [application]
    │   │   └── ApplicationDetails.vue
    │   │       ├── ApisSection.vue
    │   │       │   └── CarriedInformationEditor.vue
    │   │       ├── ResourceSection.vue  (section = components)
    │   │       ├── InformationFlowsSection.vue  (incoming)
    │   │       │   └── ConnectedResourcesSection.vue
    │   │       │       ├── ExpandableDetailRow.vue
    │   │       │       └── InformationEditor.vue
    │   │       ├── InformationFlowsSection.vue  (outgoing)
    │   │       │   └── … (same as above)
    │   │       ├── InputSection.vue
    │   │       │   ├── InformationRows.vue
    │   │       │   │   └── ViaConnection.vue
    │   │       │   └── NewInformationRow.vue
    │   │       ├── OutputSection.vue
    │   │       │   ├── InformationRows.vue
    │   │       │   │   └── ViaConnection.vue
    │   │       │   └── NewInformationRow.vue
    │   │       └── ResourceSection.vue  (section = endpoints)
    │   │
    │   ├── [database]
    │   │   └── DatabaseDetails.vue
    │   │       ├── ResourceSection.vue  (section = tables)
    │   │       └── ConnectionsDetail.vue
    │   │
    │   ├── [server]
    │   │   └── ServerDetails.vue   (no child components)
    │   │
    │   ├── [external]
    │   │   └── ExternalDetails.vue
    │   │       ├── ApisSection.vue
    │   │       │   └── CarriedInformationEditor.vue
    │   │       ├── InformationFlowsSection.vue  (incoming)
    │   │       │   └── ConnectedResourcesSection.vue
    │   │       │       ├── ExpandableDetailRow.vue
    │   │       │       └── InformationEditor.vue
    │   │       ├── InformationFlowsSection.vue  (outgoing)
    │   │       │   └── … (same as above)
    │   │       ├── InformationRows.vue  ("Receives": received, and without a flow)
    │   │       │   └── ViaConnection.vue
    │   │       ├── InformationRows.vue  ("Provides")
    │   │       ├── InformationTreePicker.vue
    │   │       └── NewInformationRow.vue
    │   │
    │   ├── [table]
    │   │   └── TableDetails.vue
    │   │       └── ContainsSection.vue
    │   │           ├── InformationRows.vue
    │   │           │   └── ViaConnection.vue
    │   │           └── NewInformationRow.vue
    │   │
    │   ├── [script]
    │   │   └── ScriptDetails.vue
    │   │       ├── InformationFlowsSection.vue  (incoming)
    │   │       │   └── ConnectedResourcesSection.vue
    │   │       │       ├── ExpandableDetailRow.vue
    │   │       │       └── InformationEditor.vue
    │   │       ├── InformationFlowsSection.vue  (outgoing)
    │   │       │   └── … (same as above)
    │   │       ├── InputSection.vue
    │   │       │   ├── InformationRows.vue
    │   │       │   │   └── ViaConnection.vue
    │   │       │   └── NewInformationRow.vue
    │   │       └── OutputSection.vue
    │   │           ├── InformationRows.vue
    │   │           │   └── ViaConnection.vue
    │   │           └── NewInformationRow.vue
    │   │
    │   ├── [file]
    │   │   └── FileDetails.vue
    │   │       ├── ContainsSection.vue
    │   │       │   ├── InformationRows.vue
    │   │       │   │   └── ViaConnection.vue
    │   │       │   └── NewInformationRow.vue
    │   │       └── (inline "users" list, no child component)
    │   │
    │   ├── [endpoint]
    │   │   └── EndpointDetails.vue
    │   │       └── UsesSection.vue
    │   │           └── InformationRows.vue
    │   │               └── ViaConnection.vue
    │   │
    │   └── [any other type]  (inline header only)
    │
    ├── [edge selected]   (checked on its own, not part of the if/else chain above)
    │   ├── (inline header)
    │   ├── ConnectionWarnings.vue
    │   └── EdgeConnectionsDetail.vue
    │
    └── [nothing selected]  (empty-state message)
```
