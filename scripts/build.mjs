#!/usr/bin/env node
/**
 * Builds the DevPalette color themes.
 *
 * Reads every palette in ./palettes, checks it for readable contrast and for
 * themes that look too much alike, and then writes:
 *   - one full VS Code theme file per palette in ./themes
 *   - the `contributes.themes` list in package.json
 *   - the themes table and the preview gallery in README.md
 *
 * Usage:
 *   node scripts/build.mjs           Check the palettes and write all files.
 *   node scripts/build.mjs --check   Check the palettes only; write nothing.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PALETTE_DIR = path.join(ROOT, 'palettes');
const THEME_DIR = path.join(ROOT, 'themes');
const CHECK_ONLY = process.argv.includes('--check');

const REQUIRED_UI = [
  'background', 'sidebar', 'activityBar', 'titleBar', 'border', 'foreground',
  'mutedForeground', 'lineNumber', 'activeLineNumber', 'currentLine', 'selection',
  'accent', 'activityIcon', 'activityIconActive', 'statusBar', 'statusBarForeground',
  'remote', 'remoteForeground', 'listSelection', 'listSelectionForeground',
  'inactiveTab', 'onAccent',
];
const REQUIRED_SYNTAX = [
  'keyword', 'string', 'function', 'type', 'number', 'comment', 'property',
  'punctuation', 'variable',
];

// Terminal colors used when a palette doesn't define its own `terminal` block.
const DEFAULT_TERMINAL = {
  dark: {
    black: '#484F58', red: '#FF7B72', green: '#7EE787', yellow: '#F2CC60',
    blue: '#79C0FF', magenta: '#D2A8FF', cyan: '#76E3EA', white: '#D0D7DE',
    brightBlack: '#6E7681', brightRed: '#FFA198', brightGreen: '#A5F0B0',
    brightYellow: '#F8DE8C', brightBlue: '#A5D6FF', brightMagenta: '#E2C5FF',
    brightCyan: '#B3F0FF', brightWhite: '#FFFFFF',
  },
  light: {
    black: '#24292F', red: '#C93C37', green: '#1A7F37', yellow: '#8A5C00',
    blue: '#0969DA', magenta: '#8250DF', cyan: '#1B7C83', white: '#6E7781',
    brightBlack: '#57606A', brightRed: '#A40E26', brightGreen: '#116329',
    brightYellow: '#6E4700', brightBlue: '#0550AE', brightMagenta: '#6639BA',
    brightCyan: '#0E5A61', brightWhite: '#8C959F',
  },
};

// ---------------------------------------------------------------------------
// Color helpers
// ---------------------------------------------------------------------------

const HEX = /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i;

function rgb(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
}

/** Returns the color with its alpha set to `alpha` (0–1). */
function alpha(hex, value) {
  const a = Math.round(value * 255).toString(16).padStart(2, '0');
  return `${hex.slice(0, 7)}${a}`.toUpperCase();
}

function luminance(hex) {
  const [r, g, b] = rgb(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two opaque colors. */
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Converts a color to OKLab, where distances match how different colors look. */
function oklab(hex) {
  const [r, g, b] = rgb(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function distance(a, b) {
  const [x, y] = [oklab(a), oklab(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

/** Picks the first candidate that reaches `min` contrast on `bg`, or the best one. */
function readable(bg, min, ...candidates) {
  const found = candidates.find((c) => contrast(c, bg) >= min);
  return found ?? candidates.reduce((best, c) => (contrast(c, bg) > contrast(best, bg) ? c : best));
}

function slugify(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------

function checkPalette(file, p) {
  const errors = [];
  const warnings = [];
  const fail = (msg) => errors.push(`${file}: ${msg}`);
  const warn = (msg) => warnings.push(`${file}: ${msg}`);

  if (typeof p.name !== 'string' || !p.name) fail('"name" is missing');
  if (p.type !== 'dark' && p.type !== 'light') fail('"type" must be "dark" or "light"');
  if (typeof p.inspiredBy !== 'string' || !p.inspiredBy) fail('"inspiredBy" is missing');

  for (const [group, keys] of [['ui', REQUIRED_UI], ['syntax', REQUIRED_SYNTAX]]) {
    for (const key of keys) {
      const value = p[group]?.[key];
      if (!HEX.test(value ?? '')) fail(`${group}.${key} must be a hex color like #1A2B3C, got ${value}`);
    }
  }
  if (errors.length) return { errors, warnings };

  const { ui, syntax } = p;
  const pairs = [
    // [label, text, background, minimum ratio, error or warning]
    ['foreground on background', ui.foreground, ui.background, 4.5, fail],
    ['status bar text', ui.statusBarForeground, ui.statusBar, 4.5, fail],
    ['remote indicator text', ui.remoteForeground, ui.remote, 4.5, fail],
    ['selected list item text', ui.listSelectionForeground, ui.listSelection, 4.5, fail],
    ['muted text on sidebar', ui.mutedForeground, ui.sidebar, 4.5, warn],
    ['active line number', ui.activeLineNumber, ui.background, 4.5, warn],
    ['text on accent (buttons, badges)', ui.onAccent, ui.accent, 3, warn],
  ];
  for (const key of ['keyword', 'string', 'function', 'type', 'number', 'property', 'variable']) {
    pairs.push([`syntax.${key}`, syntax[key], ui.background, 4.5, fail]);
  }
  pairs.push(['syntax.comment', syntax.comment, ui.background, 3, fail]);
  pairs.push(['syntax.punctuation', syntax.punctuation, ui.background, 3, fail]);

  for (const [label, text, bg, min, report] of pairs) {
    const ratio = contrast(text, bg);
    if (ratio < min) report(`${label} contrast is ${ratio.toFixed(2)}:1, needs ${min}:1`);
  }
  return { errors, warnings };
}

/** Flags pairs of themes whose background, accent and code colors are all close. */
function checkSimilarity(palettes) {
  const warnings = [];
  for (let i = 0; i < palettes.length; i += 1) {
    for (let j = i + 1; j < palettes.length; j += 1) {
      const [a, b] = [palettes[i], palettes[j]];
      if (a.type !== b.type) continue;
      const bg = distance(a.ui.background, b.ui.background);
      const accent = distance(a.ui.accent, b.ui.accent);
      const code = REQUIRED_SYNTAX
        .map((k) => distance(a.syntax[k], b.syntax[k]))
        .reduce((sum, d) => sum + d, 0) / REQUIRED_SYNTAX.length;
      if (bg < 0.05 && accent < 0.1 && code < 0.1) {
        warnings.push(`"${a.name}" and "${b.name}" look very similar `
          + `(background ${bg.toFixed(3)}, accent ${accent.toFixed(3)}, code ${code.toFixed(3)})`);
      }
    }
  }
  return warnings;
}

// ---------------------------------------------------------------------------
// Theme generation
// ---------------------------------------------------------------------------

function buildColors(p) {
  const { ui, syntax } = p;
  const dark = p.type === 'dark';
  const t = { ...DEFAULT_TERMINAL[p.type], ...p.terminal };
  const link = readable(ui.background, 4.5, ui.accent, syntax.function, ui.foreground);
  const indicator = ui.activityBarIndicator ?? ui.accent;
  const shadow = dark ? '#0000004D' : '#00000024';
  const hover = alpha(ui.foreground, dark ? 0.06 : 0.05);

  return {
    // Base
    focusBorder: alpha(ui.accent, 0.6),
    foreground: ui.foreground,
    descriptionForeground: ui.mutedForeground,
    disabledForeground: alpha(ui.mutedForeground, 0.6),
    errorForeground: t.red,
    'icon.foreground': ui.mutedForeground,
    'widget.shadow': shadow,
    'widget.border': ui.border,
    'selection.background': ui.selection,
    'sash.hoverBorder': ui.accent,
    'textLink.foreground': link,
    'textLink.activeForeground': link,
    'textPreformat.foreground': syntax.string,
    'textCodeBlock.background': ui.sidebar,
    'textBlockQuote.background': ui.sidebar,
    'textBlockQuote.border': ui.border,
    'textSeparator.foreground': ui.border,

    // Buttons, badges and form controls
    'button.background': ui.accent,
    'button.foreground': ui.onAccent,
    'button.hoverBackground': alpha(ui.accent, 0.88),
    'button.secondaryBackground': ui.listSelection,
    'button.secondaryForeground': ui.listSelectionForeground,
    'button.secondaryHoverBackground': alpha(ui.listSelection, 0.8),
    'badge.background': ui.accent,
    'badge.foreground': ui.onAccent,
    'activityBarBadge.background': ui.accent,
    'activityBarBadge.foreground': ui.onAccent,
    'extensionButton.prominentBackground': ui.accent,
    'extensionButton.prominentForeground': ui.onAccent,
    'extensionButton.prominentHoverBackground': alpha(ui.accent, 0.88),
    'checkbox.background': ui.sidebar,
    'checkbox.border': ui.border,
    'checkbox.foreground': ui.foreground,
    'dropdown.background': ui.sidebar,
    'dropdown.border': ui.border,
    'dropdown.foreground': ui.foreground,
    'dropdown.listBackground': ui.sidebar,
    'input.background': ui.sidebar,
    'input.border': ui.border,
    'input.foreground': ui.foreground,
    'input.placeholderForeground': alpha(ui.mutedForeground, 0.8),
    'inputOption.activeBorder': ui.accent,
    'inputOption.activeBackground': alpha(ui.accent, 0.2),
    'inputValidation.errorBorder': t.red,
    'inputValidation.errorBackground': ui.sidebar,
    'inputValidation.warningBorder': t.yellow,
    'inputValidation.warningBackground': ui.sidebar,
    'inputValidation.infoBorder': t.blue,
    'inputValidation.infoBackground': ui.sidebar,
    'progressBar.background': ui.accent,
    'keybindingLabel.background': ui.listSelection,
    'keybindingLabel.foreground': ui.foreground,
    'keybindingLabel.border': ui.border,
    'keybindingLabel.bottomBorder': ui.border,

    // Scroll bars
    'scrollbar.shadow': '#00000000',
    'scrollbarSlider.background': alpha(ui.foreground, 0.12),
    'scrollbarSlider.hoverBackground': alpha(ui.foreground, 0.2),
    'scrollbarSlider.activeBackground': alpha(ui.foreground, 0.3),

    // Lists and trees
    'list.activeSelectionBackground': ui.listSelection,
    'list.activeSelectionForeground': ui.listSelectionForeground,
    'list.inactiveSelectionBackground': alpha(ui.listSelection, 0.7),
    'list.inactiveSelectionForeground': ui.foreground,
    'list.hoverBackground': hover,
    'list.hoverForeground': ui.foreground,
    'list.focusOutline': alpha(ui.accent, 0.6),
    'list.focusBackground': ui.listSelection,
    'list.highlightForeground': link,
    'list.focusHighlightForeground': link,
    'list.errorForeground': t.red,
    'list.warningForeground': t.yellow,
    'list.dropBackground': alpha(ui.accent, 0.15),
    'tree.indentGuidesStroke': ui.border,

    // Activity bar
    'activityBar.background': ui.activityBar,
    'activityBar.foreground': ui.activityIconActive,
    'activityBar.inactiveForeground': ui.activityIcon,
    'activityBar.border': ui.border,
    'activityBar.activeBorder': indicator,
    'activityBar.activeBackground': ui.activityBar,

    // Side bar
    'sideBar.background': ui.sidebar,
    'sideBar.foreground': ui.foreground,
    'sideBar.border': ui.border,
    'sideBarTitle.foreground': ui.mutedForeground,
    'sideBarSectionHeader.background': ui.sidebar,
    'sideBarSectionHeader.foreground': ui.foreground,
    'sideBarSectionHeader.border': ui.border,

    // Tabs and editor groups
    'editorGroup.border': ui.border,
    'editorGroup.dropBackground': alpha(ui.accent, 0.12),
    'editorGroupHeader.tabsBackground': ui.inactiveTab,
    'editorGroupHeader.tabsBorder': ui.border,
    'editorGroupHeader.noTabsBackground': ui.background,
    'tab.activeBackground': ui.background,
    'tab.activeForeground': ui.foreground,
    'tab.activeBorderTop': ui.accent,
    'tab.unfocusedActiveBorderTop': alpha(ui.accent, 0.5),
    'tab.inactiveBackground': ui.inactiveTab,
    'tab.inactiveForeground': ui.mutedForeground,
    'tab.unfocusedActiveForeground': ui.mutedForeground,
    'tab.unfocusedInactiveForeground': alpha(ui.mutedForeground, 0.7),
    'tab.hoverBackground': ui.background,
    'tab.border': ui.border,
    'tab.lastPinnedBorder': ui.border,
    'breadcrumb.background': ui.background,
    'breadcrumb.foreground': ui.mutedForeground,
    'breadcrumb.focusForeground': ui.foreground,
    'breadcrumb.activeSelectionForeground': ui.foreground,
    'breadcrumbPicker.background': ui.sidebar,

    // Editor
    'editor.background': ui.background,
    'editor.foreground': ui.foreground,
    'editorLineNumber.foreground': ui.lineNumber,
    'editorLineNumber.activeForeground': ui.activeLineNumber,
    'editorCursor.foreground': ui.accent,
    'editor.lineHighlightBackground': ui.currentLine,
    'editor.lineHighlightBorder': '#00000000',
    'editor.selectionBackground': ui.selection,
    'editor.inactiveSelectionBackground': alpha(ui.selection, 0.18),
    'editor.selectionHighlightBackground': alpha(ui.accent, 0.15),
    'editor.wordHighlightBackground': alpha(ui.foreground, 0.08),
    'editor.wordHighlightStrongBackground': alpha(ui.accent, 0.18),
    'editor.findMatchBackground': alpha(t.yellow, 0.4),
    'editor.findMatchHighlightBackground': alpha(t.yellow, 0.2),
    'editor.findRangeHighlightBackground': ui.currentLine,
    'editor.rangeHighlightBackground': alpha(ui.accent, 0.08),
    'editor.foldBackground': alpha(ui.accent, 0.08),
    'editorLink.activeForeground': link,
    'editorIndentGuide.background1': ui.border,
    'editorIndentGuide.activeBackground1': alpha(ui.mutedForeground, 0.5),
    'editorWhitespace.foreground': ui.border,
    'editorRuler.foreground': ui.border,
    'editorCodeLens.foreground': ui.mutedForeground,
    'editorBracketMatch.background': alpha(ui.accent, 0.15),
    'editorBracketMatch.border': alpha(ui.accent, 0.5),
    'editorBracketHighlight.foreground1': syntax.keyword,
    'editorBracketHighlight.foreground2': syntax.function,
    'editorBracketHighlight.foreground3': syntax.type,
    'editorBracketHighlight.unexpectedBracket.foreground': t.red,
    'editorError.foreground': t.red,
    'editorWarning.foreground': t.yellow,
    'editorInfo.foreground': t.blue,
    'editorHint.foreground': ui.mutedForeground,
    'editorGutter.background': ui.background,
    'editorGutter.addedBackground': t.green,
    'editorGutter.modifiedBackground': t.blue,
    'editorGutter.deletedBackground': t.red,
    'editorOverviewRuler.border': ui.border,
    'editorOverviewRuler.addedForeground': alpha(t.green, 0.6),
    'editorOverviewRuler.modifiedForeground': alpha(t.blue, 0.6),
    'editorOverviewRuler.deletedForeground': alpha(t.red, 0.6),
    'editorOverviewRuler.errorForeground': t.red,
    'editorOverviewRuler.warningForeground': t.yellow,
    'editorStickyScroll.background': ui.background,
    'editorStickyScrollHover.background': ui.currentLine,
    'diffEditor.insertedTextBackground': alpha(t.green, 0.15),
    'diffEditor.removedTextBackground': alpha(t.red, 0.15),
    'diffEditor.insertedLineBackground': alpha(t.green, 0.08),
    'diffEditor.removedLineBackground': alpha(t.red, 0.08),
    'minimap.background': ui.background,
    'minimap.selectionHighlight': ui.selection,
    'minimapSlider.background': alpha(ui.foreground, 0.08),
    'minimapSlider.hoverBackground': alpha(ui.foreground, 0.14),
    'minimapSlider.activeBackground': alpha(ui.foreground, 0.2),

    // Editor widgets
    'editorWidget.background': ui.sidebar,
    'editorWidget.foreground': ui.foreground,
    'editorWidget.border': ui.border,
    'editorSuggestWidget.background': ui.sidebar,
    'editorSuggestWidget.border': ui.border,
    'editorSuggestWidget.foreground': ui.foreground,
    'editorSuggestWidget.selectedBackground': ui.listSelection,
    'editorSuggestWidget.selectedForeground': ui.listSelectionForeground,
    'editorSuggestWidget.highlightForeground': link,
    'editorHoverWidget.background': ui.sidebar,
    'editorHoverWidget.border': ui.border,
    'peekView.border': ui.accent,
    'peekViewEditor.background': ui.sidebar,
    'peekViewEditor.matchHighlightBackground': alpha(t.yellow, 0.3),
    'peekViewResult.background': ui.sidebar,
    'peekViewResult.selectionBackground': ui.listSelection,
    'peekViewResult.matchHighlightBackground': alpha(t.yellow, 0.3),
    'peekViewTitle.background': ui.sidebar,
    'peekViewTitleLabel.foreground': ui.foreground,
    'peekViewTitleDescription.foreground': ui.mutedForeground,

    // Panel and terminal
    'panel.background': ui.background,
    'panel.border': ui.border,
    'panelTitle.activeForeground': ui.foreground,
    'panelTitle.activeBorder': ui.accent,
    'panelTitle.inactiveForeground': ui.mutedForeground,
    'panelSectionHeader.background': ui.sidebar,
    'terminal.background': ui.background,
    'terminal.foreground': ui.foreground,
    'terminal.selectionBackground': ui.selection,
    'terminalCursor.foreground': ui.accent,
    'terminal.ansiBlack': t.black,
    'terminal.ansiRed': t.red,
    'terminal.ansiGreen': t.green,
    'terminal.ansiYellow': t.yellow,
    'terminal.ansiBlue': t.blue,
    'terminal.ansiMagenta': t.magenta,
    'terminal.ansiCyan': t.cyan,
    'terminal.ansiWhite': t.white,
    'terminal.ansiBrightBlack': t.brightBlack,
    'terminal.ansiBrightRed': t.brightRed,
    'terminal.ansiBrightGreen': t.brightGreen,
    'terminal.ansiBrightYellow': t.brightYellow,
    'terminal.ansiBrightBlue': t.brightBlue,
    'terminal.ansiBrightMagenta': t.brightMagenta,
    'terminal.ansiBrightCyan': t.brightCyan,
    'terminal.ansiBrightWhite': t.brightWhite,

    // Status bar
    'statusBar.background': ui.statusBar,
    'statusBar.foreground': ui.statusBarForeground,
    'statusBar.border': ui.statusBarBorder ?? ui.statusBar,
    'statusBar.noFolderBackground': ui.statusBar,
    'statusBar.noFolderForeground': ui.statusBarForeground,
    'statusBar.debuggingBackground': ui.remote,
    'statusBar.debuggingForeground': ui.remoteForeground,
    'statusBarItem.remoteBackground': ui.remote,
    'statusBarItem.remoteForeground': ui.remoteForeground,
    'statusBarItem.hoverBackground': alpha(ui.statusBarForeground, 0.12),
    'statusBarItem.activeBackground': alpha(ui.statusBarForeground, 0.2),
    'statusBarItem.prominentBackground': alpha(ui.statusBarForeground, 0.12),

    // Title bar and command center
    'titleBar.activeBackground': ui.titleBar,
    'titleBar.activeForeground': ui.foreground,
    'titleBar.inactiveBackground': ui.titleBar,
    'titleBar.inactiveForeground': ui.mutedForeground,
    'titleBar.border': ui.border,
    'commandCenter.background': ui.sidebar,
    'commandCenter.foreground': ui.mutedForeground,
    'commandCenter.border': ui.border,
    'commandCenter.activeBackground': ui.listSelection,
    'commandCenter.activeForeground': ui.foreground,

    // Menus, quick input and notifications
    'menu.background': ui.sidebar,
    'menu.foreground': ui.foreground,
    'menu.border': ui.border,
    'menu.selectionBackground': ui.listSelection,
    'menu.selectionForeground': ui.listSelectionForeground,
    'menu.separatorBackground': ui.border,
    'menubar.selectionBackground': hover,
    'quickInput.background': ui.sidebar,
    'quickInput.foreground': ui.foreground,
    'quickInputList.focusBackground': ui.listSelection,
    'quickInputList.focusForeground': ui.listSelectionForeground,
    'quickInputTitle.background': ui.sidebar,
    'pickerGroup.foreground': link,
    'pickerGroup.border': ui.border,
    'notifications.background': ui.sidebar,
    'notifications.foreground': ui.foreground,
    'notifications.border': ui.border,
    'notificationCenterHeader.background': ui.sidebar,
    'notificationLink.foreground': link,
    'debugToolBar.background': ui.sidebar,
    'debugToolBar.border': ui.border,
    'settings.headerForeground': ui.foreground,
    'settings.modifiedItemIndicator': ui.accent,

    // Source control
    'gitDecoration.addedResourceForeground': t.green,
    'gitDecoration.modifiedResourceForeground': t.yellow,
    'gitDecoration.deletedResourceForeground': t.red,
    'gitDecoration.untrackedResourceForeground': t.green,
    'gitDecoration.ignoredResourceForeground': alpha(ui.mutedForeground, 0.7),
    'gitDecoration.conflictingResourceForeground': t.magenta,
  };
}

function buildTokens(p) {
  const { syntax, monochrome } = p;
  const rule = (name, scope, foreground, fontStyle) => ({
    name,
    scope,
    settings: fontStyle ? { foreground, fontStyle } : { foreground },
  });

  return [
    rule('Comments', ['comment', 'punctuation.definition.comment'], syntax.comment, 'italic'),
    rule('Keywords', [
      'keyword', 'keyword.control', 'storage.type', 'storage.modifier',
      'keyword.operator.new', 'keyword.operator.expression', 'variable.language',
    ], syntax.keyword, monochrome ? 'bold' : undefined),
    rule('Operators and punctuation', ['keyword.operator', 'punctuation', 'meta.brace'], syntax.punctuation),
    rule('Strings', [
      'string', 'punctuation.definition.string', 'string.template',
      'punctuation.definition.template-expression',
    ], syntax.string),
    rule('Template expressions', ['meta.template.expression'], syntax.variable),
    rule('Numbers and constants', [
      'constant.numeric', 'constant.language', 'constant.character', 'constant.other',
      'string.regexp',
    ], syntax.number),
    rule('Functions', [
      'entity.name.function', 'support.function', 'meta.function-call.generic',
    ], syntax.function),
    rule('Types and classes', [
      'entity.name.type', 'entity.name.class', 'entity.other.inherited-class',
      'support.type', 'support.class', 'entity.name.namespace',
    ], syntax.type, monochrome ? 'italic' : undefined),
    rule('Variables', ['variable', 'variable.other.readwrite', 'variable.parameter'], syntax.variable),
    rule('Properties and keys', [
      'variable.other.property', 'variable.other.object.property', 'support.variable.property',
      'meta.object-literal.key', 'support.type.property-name',
    ], syntax.property),
    rule('Tags', ['entity.name.tag'], syntax.keyword),
    rule('Attributes', ['entity.other.attribute-name'], syntax.type),
    rule('Markdown headings', ['markup.heading', 'entity.name.section'], syntax.keyword, 'bold'),
    rule('Markdown bold', ['markup.bold'], syntax.variable, 'bold'),
    rule('Markdown italic', ['markup.italic'], syntax.variable, 'italic'),
    rule('Markdown code', ['markup.inline.raw', 'markup.fenced_code'], syntax.string),
    rule('Markdown links', ['markup.underline.link', 'string.other.link'], syntax.function),
    rule('Invalid', ['invalid', 'invalid.illegal'], DEFAULT_TERMINAL[p.type].red),
  ];
}

function buildSemanticTokens(p) {
  const { syntax } = p;
  return {
    function: syntax.function,
    method: syntax.function,
    class: syntax.type,
    interface: syntax.type,
    type: syntax.type,
    typeParameter: syntax.type,
    namespace: syntax.type,
    enum: syntax.type,
    enumMember: syntax.number,
    property: syntax.property,
    parameter: syntax.variable,
    variable: syntax.variable,
    'variable.defaultLibrary': syntax.type,
  };
}

function buildTheme(p) {
  return {
    $schema: 'vscode://schemas/color-theme',
    name: p.name,
    type: p.type,
    semanticHighlighting: true,
    colors: buildColors(p),
    tokenColors: buildTokens(p),
    semanticTokenColors: buildSemanticTokens(p),
  };
}

// ---------------------------------------------------------------------------
// README table and preview gallery
// ---------------------------------------------------------------------------

function themesTable(palettes) {
  const rows = palettes.map((p) => `| ${p.name} | ${p.type === 'dark' ? 'Dark' : 'Light'} | ${p.inspiredBy} |`);
  return ['| Theme | Type | Inspired by |', '| --- | --- | --- |', ...rows].join('\n');
}

// Two themes per row. Markdown has no grid, so this uses an HTML table.
function previewGallery(palettes) {
  const cell = (p) => [
    '    <td width="50%">',
    `      <strong>${p.name}</strong><br>`,
    `      <img src="images/${p.slug}.png" alt="Preview of the ${p.name} theme" width="100%">`,
    '    </td>',
  ].join('\n');
  const rows = [];
  for (let i = 0; i < palettes.length; i += 2) {
    const cells = palettes.slice(i, i + 2).map(cell);
    rows.push(`  <tr>\n${cells.join('\n')}\n  </tr>`);
  }
  return `<table>\n${rows.join('\n')}\n</table>`;
}

function replaceBetween(text, name, content) {
  const start = `<!-- ${name}:start -->`;
  const end = `<!-- ${name}:end -->`;
  const from = text.indexOf(start);
  const to = text.indexOf(end);
  if (from === -1 || to === -1) {
    console.warn(`README.md has no ${name} markers; skipped.`);
    return text;
  }
  return `${text.slice(0, from + start.length)}\n${content}\n${text.slice(to)}`;
}

async function updateReadme(palettes) {
  const file = path.join(ROOT, 'README.md');
  let readme = await readFile(file, 'utf8');
  readme = replaceBetween(readme, 'themes', themesTable(palettes));
  readme = replaceBetween(readme, 'previews', previewGallery(palettes));
  await writeFile(file, readme);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const files = (await readdir(PALETTE_DIR)).filter((f) => f.endsWith('.json')).sort();
  const palettes = [];
  const errors = [];
  const warnings = [];

  for (const file of files) {
    let palette;
    try {
      palette = JSON.parse(await readFile(path.join(PALETTE_DIR, file), 'utf8'));
    } catch (err) {
      errors.push(`${file}: not valid JSON (${err.message})`);
      continue;
    }
    const result = checkPalette(file, palette);
    errors.push(...result.errors);
    warnings.push(...result.warnings);
    if (!result.errors.length) palettes.push({ ...palette, slug: slugify(palette.name) });
  }

  const names = new Map();
  for (const p of palettes) {
    if (names.has(p.slug)) errors.push(`"${p.name}" has the same name as "${names.get(p.slug)}"`);
    names.set(p.slug, p.name);
  }
  warnings.push(...checkSimilarity(palettes));

  for (const w of warnings) console.warn(`warning  ${w}`);
  for (const e of errors) console.error(`error    ${e}`);
  if (errors.length) {
    console.error(`\n${errors.length} error(s). Nothing was written.`);
    process.exit(1);
  }

  palettes.sort((a, b) => a.name.localeCompare(b.name));
  if (CHECK_ONLY) {
    console.log(`Checked ${palettes.length} palettes: ${warnings.length} warning(s), no errors.`);
    return;
  }

  for (const p of palettes) {
    const out = path.join(THEME_DIR, `${p.slug}-color-theme.json`);
    await writeFile(out, `${JSON.stringify(buildTheme(p), null, 2)}\n`);
  }

  const pkgFile = path.join(ROOT, 'package.json');
  const pkg = JSON.parse(await readFile(pkgFile, 'utf8'));
  pkg.contributes = {
    ...pkg.contributes,
    themes: palettes.map((p) => ({
      id: p.name,
      label: p.name,
      uiTheme: p.type === 'dark' ? 'vs-dark' : 'vs',
      path: `./themes/${p.slug}-color-theme.json`,
    })),
  };
  await writeFile(pkgFile, `${JSON.stringify(pkg, null, 2)}\n`);
  await updateReadme(palettes);

  console.log(`Built ${palettes.length} themes with ${warnings.length} warning(s).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
