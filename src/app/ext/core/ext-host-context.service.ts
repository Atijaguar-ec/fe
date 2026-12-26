import { Injectable } from '@angular/core';
import { LanguageCodeHelper } from 'src/app/language-code-helper';

export interface InatraceHostContext {
  companyId: number | null;
  companyName: string | null;
  locale: string;
  basePath: string;
  getAccessToken: () => Promise<string | null>;
}

export interface MfeManifestEntry {
  slug: string;
  label: string;
  elementTag: string;
  remoteEntry: string;
  styles?: string[];
}

export function isMfeRuntimeEnabled(): boolean {
  const win = typeof window !== 'undefined' ? (window as unknown as Record<string, Record<string, unknown>>) : {};
  const raw = win['env']?.['MFE_ENABLED'];
  return raw === true || raw === 'true';
}

function readFallbackStoredToken(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return (
      localStorage.getItem('token') ||
      localStorage.getItem('access_token') ||
      sessionStorage.getItem('token') ||
      sessionStorage.getItem('access_token')
    );
  } catch {
    return null;
  }
}

@Injectable({ providedIn: 'root' })
export class ExtHostContextService {

  private tokenProvider: () => Promise<string | null> = async () => null;

  registerTokenProvider(fn: () => Promise<string | null>): void {
    this.tokenProvider = fn;
  }

  buildContext(slug: string, companyId: number | null, companyName: string | null): InatraceHostContext {
    const locale = LanguageCodeHelper.getCurrentLocale() || 'es';
    return {
      companyId,
      companyName,
      locale,
      basePath: `/${locale}/mfe/${slug}`,
      getAccessToken: async () => (await this.tokenProvider()) ?? readFallbackStoredToken()
    };
  }
}
