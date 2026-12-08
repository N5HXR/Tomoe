<script lang="ts">
  import { onMount } from 'svelte';
  import type { Part } from '../model/part';
  import { BrowserProjectStore } from '../persistence/browser-project-store';
  import { createProjectBundle, loadProjectFile } from '../persistence/project-bundle';
  import {
    createProjectDocument,
    normalizeProjectName,
    projectBundleName,
    TOMOE_BUNDLE_EXTENSION,
    TOMOE_FILE_EXTENSION,
    type ProjectAudioAsset,
    type TomoeProject,
  } from '../persistence/project-file';

  export let parts: Part[];
  export let activePartId: string;
  export let useMidiVelocity: boolean;
  export let audioTake: ProjectAudioAsset | null = null;
  export let disabled = false;
  export let onLoad: (project: TomoeProject, audioBlob: Blob | null) => void | Promise<void>;

  type ProjectPickerOptions = {
    types: Array<{
      description: string;
      accept: Record<string, string[]>;
    }>;
    excludeAcceptAllOption?: boolean;
  };

  type ProjectPickerWindow = Window & {
    showSaveFilePicker?: (options: {
      suggestedName: string;
    } & ProjectPickerOptions) => Promise<FileSystemFileHandle>;
    showOpenFilePicker?: (options: {
      multiple: false;
    } & ProjectPickerOptions) => Promise<FileSystemFileHandle[]>;
  };

  const projectBundleTypes = [
    {
      description: 'Tomoe project bundle',
      accept: { 'application/zip': [TOMOE_BUNDLE_EXTENSION] },
    },
  ];
  const projectOpenTypes = [
    ...projectBundleTypes,
    {
      description: 'Legacy Tomoe JSON project',
      accept: { 'application/json': [TOMOE_FILE_EXTENSION] },
    },
  ];

  const store = new BrowserProjectStore();

  let projectName = 'New idea';
  let currentProjectName: string | null = null;
  let currentCreatedAt: string | undefined;
  let savedProjects: TomoeProject[] = [];
  let selectedBrowserProject = '';
  let fileInput: HTMLInputElement;
  let projectDialog: HTMLDialogElement;
  let currentFileHandle: FileSystemFileHandle | null = null;
  let currentFileProjectName: string | null = null;
  let message = '';
  let isError = false;

  onMount(refreshBrowserProjects);

  function openProjectDialog() {
    refreshBrowserProjects();
    projectDialog.showModal();
  }

  function closeProjectDialog() {
    projectDialog.close();
  }

  function closeFromBackdrop(event: MouseEvent) {
    if (event.target === projectDialog) closeProjectDialog();
  }

  function refreshBrowserProjects() {
    try {
      savedProjects = store.list();
    } catch (error) {
      reportError(error);
    }
  }

  function content(name: string, createdAt?: string) {
    return {
      name,
      parts,
      activePartId,
      useMidiVelocity,
      audioTake: audioTake
        ? {
            assetId: audioTake.assetId,
            startTick: audioTake.startTick,
            durationSeconds: audioTake.durationSeconds,
            gainDb: audioTake.gainDb,
            muted: audioTake.muted,
            mimeType: audioTake.mimeType,
          }
        : null,
      createdAt,
    };
  }

  function createdAtFor(name: string, existing?: TomoeProject | null) {
    if (existing) return existing.metadata.createdAt;
    return currentProjectName?.toLocaleLowerCase() === name.toLocaleLowerCase()
      ? currentCreatedAt
      : undefined;
  }

  async function saveToBrowser() {
    if (disabled) return;
    clearMessage();
    try {
      const name = normalizeProjectName(projectName);
      const existing = store.get(name);
      if (
        existing &&
        !window.confirm(`Replace the browser save “${existing.metadata.name}”?`)
      ) return;

      const document = createProjectDocument(
        content(name, createdAtFor(name, existing)),
      );
      if (audioTake) {
        try {
          await navigator.storage?.persist?.();
        } catch {
          // IndexedDB remains available as best-effort storage if persistence is denied.
        }
      }
      await store.save(document, audioTake?.blob ?? null, true);
      adoptMetadata(document);
      selectedBrowserProject = document.metadata.name;
      refreshBrowserProjects();
      report(`Saved “${document.metadata.name}” in this browser.`);
    } catch (error) {
      reportError(error);
    }
  }

  async function openFromBrowser() {
    if (disabled || !selectedBrowserProject) return;
    clearMessage();
    try {
      const loaded = await store.load(selectedBrowserProject);
      if (!loaded) throw new Error('That browser save could not be found.');
      if (!confirmOpen(loaded.project.metadata.name)) return;
      await applyLoadedProject(loaded.project, loaded.audioBlob);
      currentFileHandle = null;
      currentFileProjectName = null;
      report(`Opened “${loaded.project.metadata.name}” from this browser.`);
    } catch (error) {
      reportError(error);
    }
  }

  async function saveToFile() {
    if (disabled) return;
    clearMessage();
    try {
      const name = normalizeProjectName(projectName);
      const document = createProjectDocument(
        content(name, createdAtFor(name)),
      );
      const bundle = await createProjectBundle(document, audioTake?.blob ?? null);
      const pickerWindow = window as ProjectPickerWindow;

      if (pickerWindow.showSaveFilePicker) {
        let handle = currentFileHandle;
        if (
          handle &&
          currentFileProjectName?.toLocaleLowerCase() === name.toLocaleLowerCase()
        ) {
          if (!window.confirm(`Replace the file “${handle.name}”?`)) return;
        } else {
          handle = await pickerWindow.showSaveFilePicker({
            suggestedName: projectBundleName(name),
            types: projectBundleTypes,
            excludeAcceptAllOption: false,
          });
        }

        const writable = await handle.createWritable();
        await writable.write(bundle);
        await writable.close();
        currentFileHandle = handle;
        currentFileProjectName = name;
        adoptMetadata(document);
        report(`Saved “${handle.name}”.`);
      } else {
        downloadBlob(projectBundleName(name), bundle);
        adoptMetadata(document);
        report(`Downloaded “${projectBundleName(name)}”.`);
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      reportError(error);
    }
  }

  async function chooseFile() {
    if (disabled) return;
    const pickerWindow = window as ProjectPickerWindow;
    if (!pickerWindow.showOpenFilePicker) {
      fileInput.click();
      return;
    }

    try {
      const [handle] = await pickerWindow.showOpenFilePicker({
        multiple: false,
        types: projectOpenTypes,
        excludeAcceptAllOption: false,
      });
      if (handle) await loadFile(await handle.getFile());
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      reportError(error);
    }
  }

  async function openFile(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    await loadFile(file);
  }

  async function loadFile(file: File) {
    clearMessage();
    try {
      const loaded = await loadProjectFile(file);
      if (!confirmOpen(loaded.project.metadata.name)) return;
      await applyLoadedProject(loaded.project, loaded.audioBlob);
      currentFileHandle = null;
      currentFileProjectName = null;
      report(`Opened “${loaded.project.metadata.name}” from ${file.name}.`);
    } catch (error) {
      reportError(error);
    }
  }

  function confirmOpen(name: string) {
    return (parts.every((part) => part.notes.length === 0) && !audioTake) ||
      window.confirm(`Open “${name}” and replace the current piano roll?`);
  }

  async function applyLoadedProject(document: TomoeProject, audioBlob: Blob | null) {
    adoptMetadata(document);
    selectedBrowserProject = document.metadata.name;
    await onLoad(document, audioBlob);
  }

  function adoptMetadata(document: TomoeProject) {
    projectName = document.metadata.name;
    currentProjectName = document.metadata.name;
    currentCreatedAt = document.metadata.createdAt;
  }

  function downloadBlob(filename: string, blob: Blob) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function report(next: string) {
    isError = false;
    message = next;
  }

  function reportError(error: unknown) {
    isError = true;
    message = error instanceof Error ? error.message : 'The project operation failed.';
  }

  function clearMessage() {
    isError = false;
    message = '';
  }

  const formatDate = (timestamp: string) =>
    new Intl.DateTimeFormat(undefined, {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(timestamp));
</script>

<button
  class="project-menu-button"
  onclick={openProjectDialog}
  disabled={disabled}
  aria-haspopup="dialog"
>
  Project…
</button>

<dialog
  class="project-dialog"
  bind:this={projectDialog}
  aria-labelledby="project-dialog-title"
  onclick={closeFromBackdrop}
>
  <section class="project-panel" aria-label="Save and open project">
    <header>
      <div>
        <span class="dialog-eyebrow">Project</span>
        <h2 id="project-dialog-title">Save or open an idea</h2>
      </div>
      <button class="close-button" onclick={closeProjectDialog} aria-label="Close project dialog">×</button>
    </header>

    <label class="project-name">
      <span>Idea name</span>
      <input bind:value={projectName} maxlength="80" disabled={disabled} />
    </label>

    <div class="project-columns">
      <section class="project-group" aria-labelledby="save-heading">
        <div>
          <h3 id="save-heading">Save</h3>
          <p>Keep this idea in Chrome or download one portable project bundle.</p>
        </div>
        <div class="project-actions" aria-label="Save project actions">
          <button onclick={saveToBrowser} disabled={disabled}>Save in browser</button>
          <button onclick={saveToFile} disabled={disabled}>Save to file</button>
        </div>
      </section>

      <section class="project-group" aria-labelledby="open-heading">
        <div>
          <h3 id="open-heading">Open</h3>
          <p>Choose a browser save or open a <code>{TOMOE_BUNDLE_EXTENSION}</code> bundle. Older <code>{TOMOE_FILE_EXTENSION}</code> files still work.</p>
        </div>
        <div class="browser-saves">
          <label>
            <span>Browser saves</span>
            <select bind:value={selectedBrowserProject} disabled={disabled || savedProjects.length === 0}>
              <option value="">{savedProjects.length ? 'Choose an idea' : 'No saved ideas yet'}</option>
              {#each savedProjects as project}
                <option value={project.metadata.name}>
                  {project.metadata.name} · {formatDate(project.metadata.updatedAt)}
                </option>
              {/each}
            </select>
          </label>
          <button onclick={openFromBrowser} disabled={disabled || !selectedBrowserProject}>
            Open browser save
          </button>
        </div>
        <button class="open-file-button" onclick={chooseFile} disabled={disabled}>Open file…</button>
      </section>
    </div>

    <input
      class="hidden-file"
      bind:this={fileInput}
      type="file"
      accept={`${TOMOE_BUNDLE_EXTENSION},${TOMOE_FILE_EXTENSION}`}
      onchange={openFile}
    />

    <div class="project-message" class:error={isError} aria-live="polite">{message}</div>
  </section>
</dialog>

<style>
  .project-menu-button {
    min-height: 34px;
    padding: 0 13px;
    border: 1px solid #444b43;
    border-radius: 9px;
    color: #d8d4c9;
    background: #252b26;
    font: inherit;
    font-size: 0.76rem;
    font-weight: 700;
    cursor: pointer;
  }

  .project-menu-button:hover:not(:disabled) {
    border-color: #806444;
    color: #f0dfc7;
    background: #393329;
  }

  .project-menu-button:disabled {
    color: #666c66;
    cursor: default;
  }

  .project-dialog {
    width: min(760px, calc(100vw - 40px));
    max-height: calc(100vh - 40px);
    padding: 0;
    border: 1px solid #4a5149;
    border-radius: 18px;
    color: #dcd7cb;
    background: #1d221e;
    box-shadow: 0 30px 90px rgba(0, 0, 0, 0.55);
  }

  .project-dialog::backdrop {
    background: rgba(8, 10, 8, 0.72);
    backdrop-filter: blur(3px);
  }

  .project-panel {
    display: grid;
    gap: 18px;
    padding: 22px;
  }

  header {
    display: flex;
    align-items: start;
    justify-content: space-between;
    gap: 20px;
  }

  .dialog-eyebrow {
    color: #c39b6c;
    font-size: 0.66rem;
    font-weight: 750;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  h2 {
    margin: 4px 0 0;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 1.45rem;
    font-weight: 500;
  }

  .close-button {
    width: 34px;
    min-height: 34px;
    padding: 0;
    border-radius: 50%;
    font-size: 1.25rem;
  }

  .project-columns {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }

  .project-group {
    display: flex;
    min-width: 0;
    min-height: 190px;
    flex-direction: column;
    gap: 14px;
    padding: 15px;
    border: 1px solid #373e37;
    border-radius: 13px;
    background: #191e1a;
  }

  .project-group h3 {
    margin: 0;
    color: #e4dfd3;
    font-size: 0.84rem;
  }

  .project-group p {
    margin: 5px 0 0;
    color: #858b84;
    font-size: 0.72rem;
    line-height: 1.45;
  }

  .project-group code {
    color: #bba98f;
  }

  label {
    display: grid;
    gap: 5px;
  }

  label > span {
    color: #858b84;
    font-size: 0.66rem;
    font-weight: 750;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  input,
  select,
  button {
    min-height: 36px;
    border: 1px solid #464d46;
    border-radius: 9px;
    color: #dcd7cb;
    background: #292f29;
    font: inherit;
    font-size: 0.76rem;
  }

  input,
  select {
    width: 100%;
    padding: 0 10px;
  }

  button {
    padding: 0 11px;
    font-weight: 700;
    cursor: pointer;
  }

  button:hover:not(:disabled) {
    border-color: #806444;
    color: #f0dfc7;
    background: #393329;
  }

  button:disabled,
  input:disabled,
  select:disabled {
    color: #666c66;
    cursor: default;
  }

  .project-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
    margin-top: auto;
  }

  .browser-saves {
    display: grid;
    gap: 7px;
  }

  .browser-saves label {
    min-width: 0;
  }

  .open-file-button {
    margin-top: auto;
  }

  .hidden-file {
    display: none;
  }

  .project-message {
    min-height: 1.2em;
    color: #8f9a8b;
    font-size: 0.72rem;
  }

  .project-message.error {
    color: #d99d89;
  }

  @media (max-width: 640px) {
    .project-columns {
      grid-template-columns: 1fr;
    }
  }
</style>
