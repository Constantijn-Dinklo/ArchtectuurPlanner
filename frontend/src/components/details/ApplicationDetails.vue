<script setup lang="ts">
import { vCollapsible } from '../../directives/collapsible';
import { computed } from 'vue';
import { useSelectedNodeProjection } from '../../projections/selectedNode.projection';
import { useResourceStore } from '../../stores/resources/resource.store.ts';
import EndpointsSection from './EndpointsSection.vue';
import ApisSection from './ApisSection.vue';
import ComponentsSection from './ComponentsSection.vue';
import InformationRelationsSection from './InformationRelationsSection.vue';
import InputSection from './InputSection.vue';
import OutputSection from './OutputSection.vue';
import { APPLICATION_HOSTINGS, getWebsiteHref } from '../../types/application.types.ts';

const resourceStore = useResourceStore();
const selectedNodeProjection = useSelectedNodeProjection();

const application = computed(() => selectedNodeProjection.nodeInfo.value?.node);

// Only the changed property is sent; the information of the application has its own routes
function updateProperty(property: 'version' | 'developer' | 'hosting' | 'websiteUrl', value: string) {
    if (!application.value) return;
    resourceStore.updateResource(application.value.id, { [property]: value });
}
</script>

<template>
    <div v-if="application" class="application-detail">

        <!-- Application -->
        <header class="application-header">
            <span class="header-icon"><i class="pi pi-desktop" /></span>

            <div class="header-text">
                <span class="type-label">Application</span>
                <h2>{{ application.name }}</h2>
            </div>
        </header>

        <section v-collapsible class="information-section">
            <div class="section-title">
                <span>Properties</span>
            </div>

            <label class="detail-property">
                <span class="detail-property-label">Version</span>
                <input
                    :value="application.version"
                    type="text"
                    class="detail-input"
                    placeholder="e.g. 2.4.1"
                    @change="updateProperty('version', ($event.target as HTMLInputElement).value)"
                />
            </label>

            <label class="detail-property">
                <span class="detail-property-label">Organisation</span>
                <input
                    :value="application.developer"
                    type="text"
                    class="detail-input"
                    placeholder="The developer of the application"
                    @change="updateProperty('developer', ($event.target as HTMLInputElement).value)"
                />
            </label>

            <label class="detail-property">
                <span class="detail-property-label">Hosting</span>
                <select
                    :value="application.hosting ?? 'unknown'"
                    class="detail-select"
                    @change="updateProperty('hosting', ($event.target as HTMLSelectElement).value)"
                >
                    <option
                        v-for="option in APPLICATION_HOSTINGS"
                        :key="option.hosting"
                        :value="option.hosting"
                    >
                        {{ option.label }}
                    </option>
                </select>
            </label>

            <!-- A SaaS application runs elsewhere, so it has a website -->
            <label
                v-if="application.hosting === 'saas'"
                class="detail-property"
            >
                <span class="detail-property-label">Website</span>
                <input
                    :value="application.websiteUrl"
                    type="url"
                    class="detail-input"
                    placeholder="https://app.example.com"
                    @change="updateProperty('websiteUrl', ($event.target as HTMLInputElement).value)"
                />
                <a
                    v-if="application.websiteUrl"
                    :href="getWebsiteHref(application.websiteUrl)"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="website-link"
                    title="Open the website"
                >
                    <i class="pi pi-external-link" />
                </a>
            </label>
        </section>

        <!-- APIs: which output information is sent through each api -->
        <ApisSection :resource-id="application.id" />

        <!-- Components: the scripts that run in this application -->
        <ComponentsSection :resource-id="application.id" />

        <!-- What this application receives from other resources, and what it sends to them -->
        <InformationRelationsSection :resource-id="application.id" direction="incoming" />
        <InformationRelationsSection :resource-id="application.id" direction="outgoing" />


        <!-- What it takes in and what it puts out -->
        <InputSection :resource-id="application.id" />
        <OutputSection :resource-id="application.id" />

        <!-- Endpoints: where the information of this application is used by people -->
        <EndpointsSection
            :resource-id="application.id"
            resource-type="application"
        />
    </div>
</template>

<style scoped>
.application-detail {
    width: 100%;
    box-sizing: border-box;

    color: #1e293b;
    font-size: 12px;
}

/* Header */

.application-header {
    display: flex;
    align-items: center;
    gap: 10px;

    padding: 14px 16px 12px;
}

.header-icon {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;

    width: 32px;
    height: 32px;
    border-radius: 8px;

    background: #eff6ff;
    color: #3b82f6;
    font-size: 14px;
}

.header-text {
    flex: 1;
    min-width: 0;
}

.application-header h2 {
    margin: 1px 0 0;
    overflow: hidden;

    font-size: 15px;
    font-weight: 600;
    white-space: nowrap;
    text-overflow: ellipsis;
}

.type-label {
    color: #94a3b8;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
}

/* Main information sections */

.information-section {
    margin: 0 12px 10px;
    padding: 10px 10px 8px;

    border: 1px solid #e2e8f0;
    border-radius: 10px;
    background: #ffffff;
}

.section-title {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 4px;

    color: #475569;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
}

/* Properties */

.website-link {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;

    width: 28px;
    height: 28px;
    border: 1px solid #e2e8f0;
    border-radius: 6px;

    color: #4f46e5;
    font-size: 11px;
    text-decoration: none;
}

.website-link:hover {
    border-color: #a5b4fc;
    background: #eef2ff;
}
</style>
