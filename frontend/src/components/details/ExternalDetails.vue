<script setup lang="ts">
    import { vCollapsible } from '../../directives/collapsible';
    import { computed } from 'vue';
    import { useResourceStore } from '../../stores/resources/resource.store';
    import { useDataSectionInformationService } from '../../services/dataSectionInformation.service';
    import { useInformationPickingService } from '../../services/informationPicking.service';
    import { EXTERNAL_KINDS, getExternalKindInfo } from '../../types/external.types';
    import { findByPath, type ExternalKind, type InformationPath, type Kind } from '../../types/resource.type';
    import type { Picked } from '../../types/informationTree.types';
    import ApisSection from './ApisSection.vue';
    import InformationRows from './InformationRows.vue';
    import InformationFlowsSection from './InformationFlowsSection.vue';
    import InformationTreePicker from './InformationTreePicker.vue';
    import NewInformationRow from './NewInformationRow.vue';

    const props = defineProps<{
        externalId: string;
    }>();

    const resourceStore = useResourceStore();
    const dataSectionInformationService = useDataSectionInformationService();
    const pickingService = useInformationPickingService();

    const external = computed(() => resourceStore.getResource(props.externalId));

    // What it receives only comes in through flows (Receives from). It stays when its flow goes, so it is removed by hand
    const received = computed(() => dataSectionInformationService.getSplit(props.externalId, 'receives'));
    const receivedCount = computed(() => resourceStore.getLooseEntries(props.externalId, 'receives').length);

    // What it provides is set by hand
    const provided = computed(() => resourceStore.getLooseEntries(external.value, 'provides'));

    async function addProvided(kind: Kind, information: object) {
        return !!external.value && resourceStore.addInformation(external.value.id, 'provides', kind, information);
    }

    // The entry it provides at exactly this place: the path starts at what is loose
    function getProvidedAt(path: InformationPath) {
        const entries = resourceStore.getEntries(external.value, 'provides');
        return findByPath(entries, path).find(entry => {
            let depth = 1;
            for (let parent = resourceStore.getEntry(entry.parentEntryId); parent; parent = resourceStore.getEntry(parent.parentEntryId)) depth++;
            return depth === path.length;
        });
    }

    // Any existing information can be provided by an external element: every object with what is in its definition,
    // and every field. What goes in an object it already provides goes in there
    const providable = computed(() => pickingService.fromDefinitions({ isPresent: path => !!getProvidedAt(path) }));

    // One by one: it stops at the first that is refused. Returns whether all of them were saved (SendPicked)
    async function addPicked(picked: Picked[]) {
        for (const pick of picked) {
            const into = pick.into && getProvidedAt(pick.into.key.split('/').map((id, index, ids) => ({
                kind: index < ids.length - 1 ? 'object' as const : pick.into!.kind,
                informationId: id
            })));
            const isSaved = await addProvided(pick.node.kind, {
                [pick.node.kind === 'field' ? 'informationFieldId' : 'informationObjectId']: pick.node.informationId,
                parentEntryId: into?.entryId,
                leaveOut: pickingService.getLeftOutPaths(pick)
            });
            if (!isSaved) return false;
        }
        return true;
    }

    function updateProperty(property: 'name' | 'externalOrganisation' | 'owner' | 'description', value: string) {
        if (!external.value) return;
        if (property === 'name' && !value.trim()) return;
        resourceStore.updateResource(external.value.id, { [property]: value });
    }

    function updateKind(kind: ExternalKind) {
        if (!external.value) return;
        resourceStore.updateResource(external.value.id, { kind });
    }

</script>

<template>
    <div v-if="external">
        <header class="detail-header">
            <span class="detail-header-icon external"><i :class="getExternalKindInfo(external.kind ?? 'unknown').icon" /></span>
            <div class="detail-header-text">
                <span class="detail-type-label">External</span>
                <h2>{{ external.name }}</h2>
            </div>
        </header>

        <section v-collapsible class="detail-section">
            <div class="detail-section-title">Properties</div>

            <label class="detail-property">
                <span class="detail-property-label">Name</span>
                <input
                    :value="external.name"
                    type="text"
                    class="detail-input"
                    @change="updateProperty('name', ($event.target as HTMLInputElement).value)"
                />
            </label>

            <label class="detail-property">
                <span class="detail-property-label">Kind</span>
                <select
                    :value="external.kind"
                    class="detail-select"
                    @change="updateKind(($event.target as HTMLSelectElement).value as ExternalKind)"
                >
                    <option
                        v-for="externalKind in EXTERNAL_KINDS"
                        :key="externalKind.kind"
                        :value="externalKind.kind"
                    >
                        {{ externalKind.label }}
                    </option>
                </select>
            </label>

            <label class="detail-property">
                <span class="detail-property-label">Organisation</span>
                <input
                    :value="external.externalOrganisation"
                    type="text"
                    class="detail-input"
                    placeholder="e.g. Belastingdienst"
                    @change="updateProperty('externalOrganisation', ($event.target as HTMLInputElement).value)"
                />
            </label>

            <label class="detail-property">
                <span class="detail-property-label">Owner</span>
                <input
                    :value="external.owner"
                    type="text"
                    class="detail-input"
                    placeholder="Contact or department"
                    @change="updateProperty('owner', ($event.target as HTMLInputElement).value)"
                />
            </label>

            <label class="detail-property description">
                <span class="detail-property-label">Description</span>
                <textarea
                    :value="external.description"
                    class="detail-input detail-textarea"
                    rows="3"
                    placeholder="What is this element and what is it used for?"
                    @change="updateProperty('description', ($event.target as HTMLTextAreaElement).value)"
                />
            </label>
        </section>

        <!-- The apis the external element offers, and what is sent through them -->
        <ApisSection :resource-id="external.id" />

        <!-- What it receives from other resources, and what it sends to them, like an application -->
        <InformationFlowsSection :resource-id="external.id" direction="incoming" />
        <InformationFlowsSection :resource-id="external.id" direction="outgoing" />

        <!-- The information the external element receives: nothing is added or moved here by hand, only removed or linked again -->
        <section v-collapsible class="detail-section">
            <div class="detail-section-title">
                <span>Receives</span>
                <span class="detail-count">{{ receivedCount }}</span>
            </div>

            <div class="detail-subtitle">Received</div>
            <InformationRows
                :resource-id="external.id"
                data-section="receives"
                :entries="received.arrived"
                empty="Nothing comes in from other parts yet"
                removable
            />

            <template v-if="received.withoutFlow.length">
                <div class="detail-subtitle">Without a flow</div>
                <InformationRows
                    :resource-id="external.id"
                    data-section="receives"
                    :entries="received.withoutFlow"
                    removable
                />
            </template>
        </section>

        <!-- The information we can read from the external element -->
        <section v-collapsible class="detail-section">
            <div class="detail-section-title">
                <span>Provides</span>
                <span class="detail-count">
                    {{ provided.length }}
                </span>
            </div>

            <InformationRows
                :resource-id="external.id"
                data-section="provides"
                :entries="provided"
                empty="Nothing provided yet. Add the information that can be read from this element."
                removable
                editable
            />

            <InformationTreePicker
                :nodes="providable"
                placeholder="+ Add existing information…"
                empty-message="No information yet"
                :send="addPicked"
            />
            <NewInformationRow
                @add-field="information => addProvided('field', information)"
                @add-object="information => addProvided('object', information)"
            />
        </section>

    </div>
</template>

<style scoped>
.detail-property.description {
    align-items: flex-start;
    padding-top: 4px;
}

.detail-property.description .detail-property-label {
    padding-top: 6px;
}

.detail-textarea {
    height: auto;
    min-height: 56px;
    padding: 6px 8px;
    resize: vertical;
}

.api-item + .api-item {
    padding-top: 4px;
    border-top: 1px dashed #eef2f7;
}

.api-auth {
    display: inline-flex;
    align-items: center;
    gap: 3px;

    color: #64748b;
    font-size: 10px;
    cursor: pointer;
}

.object-icon {
    color: #6366f1;
    font-size: 11px;
}
</style>
