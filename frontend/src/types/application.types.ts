import type { CanvasComponentRow } from './component.types';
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

    // Only at the detail level of detail: the endpoints of the application
    endpoints?: ApplicationNodeEndpoint[];

    // From the database level on: the scripts that run in the application
    components?: CanvasComponentRow[];
}

export interface ApplicationNodeEndpoint {
    id: string;
    name: string;
    icon: string;
    objectNames: string[];
    fieldNames: string[];
    // Information the endpoint uses that has no way of getting to the application: shown as an error
    missingObjectNames: string[];
    missingFieldNames: string[];
}