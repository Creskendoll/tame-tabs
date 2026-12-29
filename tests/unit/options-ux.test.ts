import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DraftInput,
  mergeDomainRule,
  normalizeDomainInput,
} from '../../src/options/sections/DomainRulesSection';
import { shouldApplyAiStatus } from '../../src/options/sections/LocalAiSection';
import NamingTemplatesSection, {
  NamingTemplateEditor,
} from '../../src/options/sections/NamingTemplatesSection';
import GroupedTabsSection, {
  normalizeGroupTitle,
  shouldShowReset,
} from '../../src/options/sections/GroupedTabsSection';
import type { WindowGroupSnapshot } from '../../src/shared/messages';
import { CHROME_GROUP_COLORS, DEFAULT_SETTINGS } from '../../src/shared/types';
import { CHROME_COLOR_HEX, ColorPicker, ColorPickerPalette } from '../../src/ui/ColorPicker';

const reactHooks = vi.hoisted(() => ({
  active: false,
  slots: [] as Array<{ value?: unknown; deps?: unknown[]; cleanup?: unknown }>,
  index: 0,
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();

  function depsChanged(previous: { deps?: unknown[] } | undefined, deps?: unknown[]): boolean {
    if (!previous || !deps || !previous.deps) return true;
    return deps.some((dependency, index) => dependency !== previous.deps![index]);
  }

  return {
    ...actual,
    useState: ((initial: unknown) => {
      if (!reactHooks.active) return actual.useState(initial as never);
      const index = reactHooks.index++;
      let slot = reactHooks.slots[index];
      if (!slot) {
        slot = {
          value: typeof initial === 'function' ? (initial as () => unknown)() : initial,
        };
        reactHooks.slots[index] = slot;
      }
      const setValue = (next: unknown) => {
        slot!.value =
          typeof next === 'function' ? (next as (previous: unknown) => unknown)(slot!.value) : next;
      };
      return [slot.value, setValue];
    }) as unknown as typeof actual.useState,
    useRef: ((initial: unknown) => {
      if (!reactHooks.active) return actual.useRef(initial as never);
      const index = reactHooks.index++;
      let slot = reactHooks.slots[index];
      if (!slot) {
        slot = { value: { current: initial } };
        reactHooks.slots[index] = slot;
      }
      return slot.value as never;
    }) as unknown as typeof actual.useRef,
    useContext: ((context: unknown) => {
      if (!reactHooks.active) return actual.useContext(context as never);
      reactHooks.index++;
      return null;
    }) as unknown as typeof actual.useContext,
    useEffect: ((effect: () => void | (() => void), deps?: unknown[]) => {
      if (!reactHooks.active) return actual.useEffect(effect, deps as never);
      const index = reactHooks.index++;
      const previous = reactHooks.slots[index];
      if (!depsChanged(previous, deps)) return;
      if (typeof previous?.cleanup === 'function') (previous.cleanup as () => void)();
      reactHooks.slots[index] = { value: previous?.value, deps, cleanup: effect() };
    }) as unknown as typeof actual.useEffect,
    useCallback: ((callback: (...args: never[]) => unknown, deps?: unknown[]) => {
      if (!reactHooks.active) return actual.useCallback(callback as never, deps as never);
      const index = reactHooks.index++;
      const previous = reactHooks.slots[index];
      if (!depsChanged(previous, deps)) return previous!.value;
      reactHooks.slots[index] = { value: callback, deps };
      return callback;
    }) as unknown as typeof actual.useCallback,
    useMemo: ((factory: () => unknown, deps?: unknown[]) => {
      if (!reactHooks.active) return actual.useMemo(factory, deps as never);
      const index = reactHooks.index++;
      const previous = reactHooks.slots[index];
      if (!depsChanged(previous, deps)) return previous!.value;
      const value = factory();
      reactHooks.slots[index] = { value, deps };
      return value;
    }) as unknown as typeof actual.useMemo,
  };
});

afterEach(() => {
  reactHooks.active = false;
  reactHooks.slots = [];
  reactHooks.index = 0;
  vi.useRealTimers();
});

interface TestProps {
  id?: string;
  'aria-label'?: string;
  value?: string;
  children?: ReactNode;
  onChange?: (event: { target: { value?: string; checked?: boolean } }) => void;
  onBlur?: () => void;
  onKeyDown?: (event: { key: string; preventDefault: () => void }) => void;
}

type TestElement = ReactElement<TestProps>;

function findElement(
  node: ReactNode,
  predicate: (element: TestElement) => boolean,
): TestElement | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child, predicate);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement(node)) return null;
  const element = node as TestElement;
  if (predicate(element)) return element;
  return findElement(element.props.children, predicate);
}

function runEffectCleanups() {
  for (const slot of reactHooks.slots) {
    if (slot && typeof slot.cleanup === 'function') {
      (slot.cleanup as () => void)();
      slot.cleanup = undefined;
    }
  }
}

describe('shared ColorPicker', () => {
  it('exposes hex values for all nine Chrome group colors', () => {
    expect(Object.keys(CHROME_COLOR_HEX).sort()).toEqual([...CHROME_GROUP_COLORS].sort());
  });

  it('renders an accessible compact trigger with the selected color', () => {
    const html = renderToStaticMarkup(
      createElement(ColorPicker, {
        value: 'blue',
        ariaLabel: 'Fixed group color',
        showLabel: true,
        onChange: () => undefined,
      }),
    );
    expect(html).toContain('aria-label="Fixed group color"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('dropdown');
    expect(html).toContain(CHROME_COLOR_HEX.blue);
    expect(html).toContain('blue');
  });

  it('renders a w-max 3x3 popover with all nine non-overlapping swatches', () => {
    const html = renderToStaticMarkup(
      createElement(ColorPickerPalette, {
        value: 'blue',
        onChange: () => undefined,
      }),
    );
    expect(html).toContain('dropdown-content');
    expect(html).toContain('mt-2');
    expect(html).toContain('p-2');
    expect(html).toContain('w-max');
    expect(html).toContain('grid-cols-3');
    expect(html).not.toContain('btn-circle');
    expect(html).toContain('aria-label="Choose color"');
    expect(html.match(/<button/g)).toHaveLength(9);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    for (const color of CHROME_GROUP_COLORS) {
      expect(html).toContain(`aria-label="${color}"`);
      expect(html).toContain(`title="${color}"`);
    }
  });

  it('renders a compact icon-only trigger for popup group rows', () => {
    const html = renderToStaticMarkup(
      createElement(ColorPicker, {
        value: 'blue',
        compact: true,
        ariaLabel: 'Group color for Trip',
        onChange: () => undefined,
      }),
    );
    expect(html).toContain('btn btn-ghost btn-xs btn-square');
    expect(html).toContain('aria-label="Group color for Trip"');
    expect(html).not.toContain('▾');
    expect(html).not.toContain('>blue<');
  });

  it('supports viewport-positioned palettes with custom class and style', () => {
    const html = renderToStaticMarkup(
      createElement(ColorPickerPalette, {
        value: 'blue',
        onChange: () => undefined,
        className: 'fixed-palette',
        style: { position: 'fixed', top: 10, left: 20 },
      }),
    );
    expect(html).toContain('dropdown-content');
    expect(html).toContain('mt-2');
    expect(html).toContain('fixed-palette');
    expect(html).toContain('position:fixed');
  });
});

describe('NamingTemplatesSection dirty-only reset controls', () => {
  it('hides reset buttons when naming values match defaults', () => {
    const html = renderToStaticMarkup(
      createElement(NamingTemplateEditor, {
        initialNaming: DEFAULT_SETTINGS.naming,
        updateSettings: async () => null,
        strategy: 'subdirectory',
      }),
    );
    expect(html).not.toContain('Reset separator');
    expect(html).not.toContain('Reset to default');
  });

  it('shows reset buttons only for changed naming values', () => {
    const html = renderToStaticMarkup(
      createElement(NamingTemplateEditor, {
        initialNaming: {
          ...DEFAULT_SETTINGS.naming,
          separator: ' | ',
          domain: '{domain}.{tld}',
        },
        updateSettings: async () => null,
        strategy: 'domain',
      }),
    );
    expect(html).toContain('Reset separator');
    expect(html.match(/Reset to default/g)).toHaveLength(1);
    expect(html).toContain('YouTube.com');
  });

  it('previews multi-segment subdirectory sample data for all path tokens and domain templates', () => {
    const renderSubdirectory = (naming: typeof DEFAULT_SETTINGS.naming) =>
      renderToStaticMarkup(
        createElement(NamingTemplateEditor, {
          initialNaming: naming,
          updateSettings: async () => null,
          strategy: 'subdirectory',
        }),
      );

    const defaultHtml = renderSubdirectory(DEFAULT_SETTINGS.naming);
    expect(defaultHtml).toContain('<span class="font-semibold">Github • Acme</span>');
    expect(defaultHtml).toContain('>{path:first}</button>');
    expect(defaultHtml).toContain('>{path:last}</button>');
    expect(defaultHtml).toContain('>{path:full}</button>');
    expect(defaultHtml).not.toContain('{pathSegment}');
    expect(defaultHtml).not.toContain('Example • Api');

    const lastHtml = renderSubdirectory({
      ...DEFAULT_SETTINGS.naming,
      subdirectory: '{domain}{sep}{path:last}',
    });
    expect(lastHtml).toContain('<span class="font-semibold">Github • Pull</span>');

    const fullHtml = renderSubdirectory({
      ...DEFAULT_SETTINGS.naming,
      subdirectory: '{domain}{sep}{path:full}',
    });
    expect(fullHtml).toContain('<span class="font-semibold">Github • Acme • Web-app • Pull</span>');

    const customSeparatorHtml = renderSubdirectory({
      ...DEFAULT_SETTINGS.naming,
      subdirectory: '{domain}{sep}{path:full}',
      separator: ' / ',
    });
    expect(customSeparatorHtml).toContain(
      '<span class="font-semibold">Github / Acme / Web-app / Pull</span>',
    );

    const domainHtml = renderToStaticMarkup(
      createElement(NamingTemplateEditor, {
        initialNaming: DEFAULT_SETTINGS.naming,
        updateSettings: async () => null,
        strategy: 'domain',
      }),
    );
    expect(domainHtml).toContain('<span class="font-semibold">YouTube</span>');
  });

  it('describes immediate updates to existing managed group titles', () => {
    const html = renderToStaticMarkup(createElement(NamingTemplatesSection));
    expect(html).toContain('existing managed group titles');
    expect(html).not.toContain('Changes apply to future groupings');
  });
});

describe('GroupedTabsSection inline rename and reset', () => {
  const snapshot: WindowGroupSnapshot = {
    windowId: 1,
    groups: [
      {
        groupId: 200,
        title: 'Custom Title',
        color: 'blue',
        collapsed: false,
        managedByTameTabs: true,
        groupKey: 'domain:example.com',
        defaultTitle: 'Example',
        tabs: [],
      },
      {
        groupId: 201,
        title: 'Example',
        color: 'green',
        collapsed: false,
        managedByTameTabs: true,
        groupKey: 'domain:example.org',
        defaultTitle: 'Example',
        tabs: [],
      },
      {
        groupId: 500,
        title: 'Manual',
        color: 'grey',
        collapsed: false,
        managedByTameTabs: false,
        tabs: [],
      },
    ],
    ungroupedEligibleCount: 0,
  };

  it('removes the Rename button and shows Reset only for changed titles', () => {
    const html = renderToStaticMarkup(
      createElement(GroupedTabsSection, { initialSnapshot: snapshot }),
    );
    expect(html).not.toContain('Rename');
    expect(html.match(/>Reset</g)).toHaveLength(1);
    expect(html).toContain('value="Custom Title"');
    expect(html).toContain('Group color for Custom Title');
  });

  it('normalizes typed titles and ignores whitespace-only titles', () => {
    expect(normalizeGroupTitle('  Custom  ')).toBe('Custom');
    expect(normalizeGroupTitle('   ')).toBeNull();
    expect(normalizeGroupTitle('')).toBeNull();
  });

  it('decides reset visibility from displayed and default titles', () => {
    expect(shouldShowReset('Custom', 'Example')).toBe(true);
    expect(shouldShowReset('Example', 'Example')).toBe(false);
    expect(shouldShowReset('Custom', undefined)).toBe(false);
    expect(shouldShowReset('Custom', '')).toBe(false);
  });
});

describe('DomainRulesSection draft inputs and deduplication', () => {
  it('normalizes dotted domains without stripping significant dots mid-input', () => {
    expect(normalizeDomainInput('docs.github.com')).toBe('docs.github.com');
    expect(normalizeDomainInput('docs.github.com.')).toBe('docs.github.com');
    expect(normalizeDomainInput('  https://Docs.GitHub.com/path  ')).toBe('docs.github.com');
    expect(normalizeDomainInput('   ')).toBe('');
  });

  it('replaces an existing rule in place when adding or editing a duplicate domain', () => {
    const rules = [
      { domain: 'github.com', categoryId: 'news', includeSubdomains: true },
      { domain: 'example.com', categoryId: 'development', includeSubdomains: true },
    ];
    const added = mergeDomainRule(rules, {
      domain: 'GitHub.com',
      categoryId: 'development',
      includeSubdomains: false,
    });
    expect(added).toEqual([
      { domain: 'GitHub.com', categoryId: 'development', includeSubdomains: false },
      rules[1],
    ]);

    const collided = mergeDomainRule(rules, { ...rules[0], domain: 'example.com' }, 0);
    expect(collided).toEqual([{ ...rules[0], domain: 'example.com' }]);

    const edited = mergeDomainRule(rules, { ...rules[1], domain: 'docs.github.com' }, 1);
    expect(edited).toEqual([rules[0], { ...rules[1], domain: 'docs.github.com' }]);
  });

  it('buffers dotted input and commits once on blur or Enter', () => {
    reactHooks.active = true;
    const commit = vi.fn<(raw: string) => string>((raw) => normalizeDomainInput(raw));
    const render = () => {
      reactHooks.index = 0;
      return DraftInput({
        value: 'github.com',
        ariaLabel: 'Rule domain',
        className: 'input',
        commit,
      }) as unknown as TestElement;
    };

    let tree = render();
    let input = findElement(tree, (element) => element.type === 'input');
    input?.props.onChange?.({ target: { value: 'docs.' } });
    expect(commit).not.toHaveBeenCalled();

    tree = render();
    input = findElement(tree, (element) => element.type === 'input');
    expect(input?.props.value).toBe('docs.');
    input?.props.onKeyDown?.({ key: 'Enter', preventDefault: () => undefined });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith('docs.');

    tree = render();
    input = findElement(tree, (element) => element.type === 'input');
    expect(input?.props.value).toBe('docs');
    input?.props.onChange?.({ target: { value: 'docs.github.com' } });
    tree = render();
    input = findElement(tree, (element) => element.type === 'input');
    input?.props.onBlur?.();
    expect(commit).toHaveBeenCalledTimes(2);
    expect(commit).toHaveBeenLastCalledWith('docs.github.com');
  });
});

describe('NamingTemplateEditor draft syncing and flushing', () => {
  it('flushes pending debounced saves immediately on blur', () => {
    vi.useFakeTimers();
    reactHooks.active = true;
    const updateSettings = vi.fn<() => Promise<null>>(async () => null);
    const render = () => {
      reactHooks.index = 0;
      return NamingTemplateEditor({
        initialNaming: DEFAULT_SETTINGS.naming,
        updateSettings,
        strategy: 'subdirectory',
      }) as unknown as TestElement;
    };

    let tree = render();
    let input = findElement(
      tree,
      (element) => element.type === 'input' && element.props.id === 'naming-template-subdirectory',
    );
    input?.props.onChange?.({ target: { value: '{domain}' } });
    expect(updateSettings).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    tree = render();
    input = findElement(
      tree,
      (element) => element.type === 'input' && element.props.id === 'naming-template-subdirectory',
    );
    input?.props.onBlur?.();
    expect(updateSettings).toHaveBeenCalledTimes(1);
    expect(updateSettings).toHaveBeenCalledWith({
      naming: { ...DEFAULT_SETTINGS.naming, subdirectory: '{domain}' },
    });
  });

  it('flushes the latest pending template draft on unmount', () => {
    vi.useFakeTimers();
    reactHooks.active = true;
    const updateSettings = vi.fn<() => Promise<null>>(async () => null);
    reactHooks.index = 0;
    const tree = NamingTemplateEditor({
      initialNaming: DEFAULT_SETTINGS.naming,
      updateSettings,
      strategy: 'subdirectory',
    }) as unknown as TestElement;
    const input = findElement(
      tree,
      (element) => element.type === 'input' && element.props.id === 'naming-template-subdirectory',
    );
    input?.props.onChange?.({ target: { value: '{tld}' } });
    expect(updateSettings).not.toHaveBeenCalled();
    runEffectCleanups();
    expect(updateSettings).toHaveBeenCalledTimes(1);
    expect(updateSettings).toHaveBeenCalledWith({
      naming: { ...DEFAULT_SETTINGS.naming, subdirectory: '{tld}' },
    });
  });

  it('syncs external naming changes while clean', () => {
    reactHooks.active = true;
    const updateSettings = vi.fn<() => Promise<null>>(async () => null);
    const render = (naming: typeof DEFAULT_SETTINGS.naming) => {
      reactHooks.index = 0;
      return NamingTemplateEditor({
        initialNaming: naming,
        updateSettings,
        strategy: 'subdirectory',
      }) as unknown as TestElement;
    };
    render(DEFAULT_SETTINGS.naming);
    const updatedNaming = { ...DEFAULT_SETTINGS.naming, subdirectory: '{category}' };
    render(updatedNaming);
    const tree = render(updatedNaming);
    const input = findElement(
      tree,
      (element) => element.type === 'input' && element.props.id === 'naming-template-subdirectory',
    );
    expect(input?.props.value).toBe('{category}');
  });
});

describe('Local AI download polling guard', () => {
  it('ignores premature downloadable poll responses while a download is active', () => {
    expect(shouldApplyAiStatus({ state: 'downloadable' }, true)).toBe(false);
    expect(shouldApplyAiStatus({ state: 'downloadable' }, false)).toBe(true);
    expect(shouldApplyAiStatus({ state: 'downloading', downloadProgress: 0.2 }, true)).toBe(true);
    expect(shouldApplyAiStatus({ state: 'available' }, true)).toBe(true);
  });
});
