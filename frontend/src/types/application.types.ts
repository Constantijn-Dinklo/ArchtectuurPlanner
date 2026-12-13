import type { CanvasComponentSection } from './component.types';
import type { Node } from '@vue-flow/core';

import type { InformationField } from "./informationField.type";
import type { ResolvedInformationObject } from "./informationObject.type";
import type { ApplicationHosting } from "./resource.type";

export const APPLICATION_HOSTINGS: { hosting: ApplicationHosting, label: string }[] = [
    { hosting: 'unknown', label: 'Unknown' },
    { hosting: 'saas', label: 'SaaS' },
    { hosting: 'onPremise', label: 'On-premise' }
];

// A website typed without a protocol is opened as https
export function getWebsiteHref(url: string) {
    return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

export type ApplicationNode = Node<ApplicationNodeData>;

export interface ApplicationNodeData {
    label: string;
    resourceId: string;

    // Only for a SaaS application with a website: where to open it
    websiteHref?: string;

    inputInformationFields?: InformationField[];
    outputInformationFields?: InformationField[];

    inputInformationObjects?: ResolvedInformationObject[];
    outputInformationObjects?: ResolvedInformationObject[];

    // From the database level on: the scripts that run in the application and its endpoints, per resource section
    components?: CanvasComponentSection[];
}
