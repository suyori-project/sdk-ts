/**
 * Plugin manifest validation, fluent builder, and lifecycle helpers.
 */

import {
  CONTRACT_VERSION,
  type ConcreteHealthState,
  type ConcreteMediaDomain,
  type ConcretePluginCategory,
  type HealthState,
  type MediaDomain,
  type PluginCategory,
  type PluginManifest,
  type ProtoStruct,
  type RateLimitBucket,
} from "../contracts/v1.js";

/** Suyori identifier regex matching `schemas/v1/config.schema.json`. */
export const PLUGIN_IDENTIFIER_REGEX = /^[a-z][a-z0-9_-]{1,62}$/;

/** Strict SemVer 2.0.0 regular expression. */
export const SEMVER_REGEX =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

export class ManifestValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ManifestValidationError";
  }
}

/** Validate a Suyori plugin identifier (`^[a-z][a-z0-9_-]{1,62}$`). */
export function validateIdentifier(id: string): void {
  if (!PLUGIN_IDENTIFIER_REGEX.test(id)) {
    throw new ManifestValidationError(
      `Invalid plugin identifier "${id}": must match ${PLUGIN_IDENTIFIER_REGEX.source}`,
    );
  }
}

/** Validate a strict SemVer 2.0.0 version string. */
export function validateSemVer(version: string): void {
  if (!SEMVER_REGEX.test(version)) {
    throw new ManifestValidationError(
      `Invalid plugin version "${version}": must be valid SemVer 2.0.0`,
    );
  }
}

/** Validate all invariants on a `PluginManifest`. */
export function validateManifest(manifest: PluginManifest): void {
  if (!manifest.id) {
    throw new ManifestValidationError("manifest.id must not be empty");
  }
  validateIdentifier(manifest.id);
  if (!manifest.name || manifest.name.trim().length === 0) {
    throw new ManifestValidationError("manifest.name must not be empty");
  }
  if (!manifest.version) {
    throw new ManifestValidationError("manifest.version must not be empty");
  }
  validateSemVer(manifest.version);
  if (manifest.contractVersion !== CONTRACT_VERSION) {
    throw new ManifestValidationError(
      `manifest.contractVersion "${manifest.contractVersion}" must equal "${CONTRACT_VERSION}"`,
    );
  }
  if (!manifest.licenseSpdx || manifest.licenseSpdx.trim().length === 0) {
    throw new ManifestValidationError("manifest.licenseSpdx must not be empty");
  }
  if (!Array.isArray(manifest.categories) || manifest.categories.length === 0) {
    throw new ManifestValidationError(
      "manifest.categories must contain at least one category",
    );
  }
  for (const cat of manifest.categories) {
    if (cat === "PLUGIN_CATEGORY_UNSPECIFIED") {
      throw new ManifestValidationError(
        "PLUGIN_CATEGORY_UNSPECIFIED is not allowed in manifest.categories",
      );
    }
  }
  if (manifest.supportedDomains) {
    for (const domain of manifest.supportedDomains) {
      if (domain === "MEDIA_DOMAIN_UNSPECIFIED") {
        throw new ManifestValidationError(
          "MEDIA_DOMAIN_UNSPECIFIED is not allowed in manifest.supportedDomains",
        );
      }
    }
  }
}

export interface ManifestIdentityInput {
  id: string;
  name: string;
  version: string;
  licenseSpdx: string;
  contractVersion?: string;
}

/** Validated fluent builder for `suyori.plugin.v1.PluginManifest`. */
export class ManifestBuilder {
  private readonly id: string;
  private readonly name: string;
  private readonly version: string;
  private readonly licenseSpdx: string;
  private _contractVersion: string;
  private readonly categories: PluginCategory[] = [];
  private readonly supportedDomains: MediaDomain[] = [];
  private readonly egressHostsHint: string[] = [];
  private _supportsBatching = false;

  constructor(identity: ManifestIdentityInput);
  constructor(id: string, name: string, version: string, licenseSpdx: string);
  constructor(
    idOrIdentity: string | ManifestIdentityInput,
    name?: string,
    version?: string,
    licenseSpdx?: string,
  ) {
    if (typeof idOrIdentity === "string") {
      this.id = idOrIdentity;
      this.name = name ?? "";
      this.version = version ?? "";
      this.licenseSpdx = licenseSpdx ?? "";
      this._contractVersion = CONTRACT_VERSION;
    } else {
      this.id = idOrIdentity.id;
      this.name = idOrIdentity.name;
      this.version = idOrIdentity.version;
      this.licenseSpdx = idOrIdentity.licenseSpdx;
      this._contractVersion = idOrIdentity.contractVersion ?? CONTRACT_VERSION;
    }
  }

  contractVersion(version: string): this {
    this._contractVersion = version;
    return this;
  }

  category(category: ConcretePluginCategory | PluginCategory): this {
    if (!this.categories.includes(category)) this.categories.push(category);
    return this;
  }

  domain(domain: ConcreteMediaDomain | MediaDomain): this {
    if (!this.supportedDomains.includes(domain)) this.supportedDomains.push(domain);
    return this;
  }

  egressHost(host: string): this {
    const trimmed = host.trim();
    if (trimmed.length > 0 && !this.egressHostsHint.includes(trimmed)) {
      this.egressHostsHint.push(trimmed);
    }
    return this;
  }

  supportsBatching(enabled: boolean): this {
    this._supportsBatching = enabled;
    return this;
  }

  build(): PluginManifest {
    const manifest: PluginManifest = {
      id: this.id,
      name: this.name,
      version: this.version,
      contractVersion: this._contractVersion,
      licenseSpdx: this.licenseSpdx,
      categories: [...this.categories],
      supportedDomains: [...this.supportedDomains],
      egressHostsHint: [...this.egressHostsHint],
      supportsBatching: this._supportsBatching,
    };
    validateManifest(manifest);
    return manifest;
  }
}

/** Structured result returned by `PluginLifecycle.healthCheck`. */
export interface HealthReportData {
  state: ConcreteHealthState | HealthState;
  message: string;
  details?: Record<string, string>;
  checkedAt?: string;
}

export const HealthReport = {
  healthy(message = "ok", details?: Record<string, string>): HealthReportData {
    return { state: "HEALTH_STATE_HEALTHY", message, details };
  },
  degraded(message: string, details?: Record<string, string>): HealthReportData {
    return { state: "HEALTH_STATE_DEGRADED", message, details };
  },
  unhealthy(message: string, details?: Record<string, string>): HealthReportData {
    return { state: "HEALTH_STATE_UNHEALTHY", message, details };
  },
} as const;

/** Structured result returned by `PluginLifecycle.validateConfig`. */
export interface ConfigValidationData {
  errors?: string[];
  warnings?: string[];
}

export const ConfigValidation = {
  ok(warnings: string[] = []): ConfigValidationData {
    return { errors: [], warnings };
  },
  invalid(errors: string[], warnings: string[] = []): ConfigValidationData {
    return { errors, warnings };
  },
} as const;

/** Lifecycle contract implemented by every Suyori plugin. */
export interface PluginLifecycle {
  manifest(): PluginManifest;
  healthCheck(): HealthReportData | Promise<HealthReportData>;
  validateConfig?(
    config: ProtoStruct | undefined,
  ): ConfigValidationData | Promise<ConfigValidationData>;
  rateLimits?(): RateLimitBucket[] | Promise<RateLimitBucket[]>;
}
