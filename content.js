console.log("AI Studio Prompt Manager: Content script loaded.");

const AIPM_PREFIX = 'aipm'; // AI Studio Prompt Manager Prefix
const STORAGE_KEY = 'aiStudioPrompts';
const TARGET_TEXTAREA_SELECTOR = 'textarea[aria-label="System instructions"]';
const BUTTON_CONTAINER_SELECTOR = 'ms-system-instructions'; // Target element to insert button relative to

let manageButton = null;
let modalOverlay = null;
let promptListElement = null;
let promptLabelInput = null;
let promptTextInput = null;
let addEditForm = null;
let saveButton = null;
let editingPromptId = null; // Track if we are editing
let cancelEditButton = null;
let editModeIndicator = null;

// --- Initialization ---

function init() {
    console.log("AIPM: Initializing...");
    // Use MutationObserver to wait for the target element to appear
    const observer = new MutationObserver((mutationsList, observer) => {
        const targetContainer = document.querySelector(BUTTON_CONTAINER_SELECTOR);
        if (targetContainer && !document.getElementById(`${AIPM_PREFIX}-manage-button`)) {
            console.log("AIPM: Target container found. Injecting button.");
            injectManageButton(targetContainer);
            injectModal();
            // Optionally disconnect observer if AI Studio is SPA and container might disappear/reappear
            // observer.disconnect();
        } else if (targetContainer && document.getElementById(`${AIPM_PREFIX}-manage-button`)) {
            // Button already exists, maybe page re-rendered? Ensure listener attached.
             if (manageButton && !manageButton.onclick) {
                 manageButton.onclick = toggleModal;
             }
        }
         // If target is not found yet, observer continues waiting...
    });

    observer.observe(document.body, { childList: true, subtree: true });
}

// --- UI Injection ---

function injectManageButton(targetContainer) {
    // Try to find a specific element within the container for more precise placement
    const referenceElement = targetContainer.querySelector('button[aria-label="Close system instructions"]'); // The 'expand_less' button

    if (!referenceElement) {
        console.warn("AIPM: Could not find reference element for button placement. Appending to container.");
    }

    manageButton = document.createElement('button');
    manageButton.id = `${AIPM_PREFIX}-manage-button`;
    manageButton.className = `${AIPM_PREFIX}-manage-button`;
    manageButton.textContent = 'Manage Prompts';
    manageButton.onclick = toggleModal;

    if (referenceElement && referenceElement.parentNode) {
         // Insert *before* the close button seems reasonable
        referenceElement.parentNode.insertBefore(manageButton, referenceElement);
    } else {
        // Fallback: Append directly to the container found
        targetContainer.appendChild(manageButton);
    }
    console.log("AIPM: Manage Prompts button injected.");
}

function injectModal() {
    if (document.getElementById(`${AIPM_PREFIX}-modal-overlay`)) return; // Already injected

    modalOverlay = document.createElement('div');
    modalOverlay.id = `${AIPM_PREFIX}-modal-overlay`;
    modalOverlay.className = `${AIPM_PREFIX}-modal-overlay`;
    modalOverlay.style.display = 'none'; // Initially hidden

    const modalContent = document.createElement('div');
    modalContent.className = `${AIPM_PREFIX}-modal-content`;

    // Prevent clicks inside modal from closing it
    modalContent.addEventListener('click', (e) => e.stopPropagation());

    // Close button
    const closeButton = document.createElement('button');
    closeButton.className = `${AIPM_PREFIX}-modal-close-button`;
    closeButton.innerHTML = '×'; // 'x' symbol
    closeButton.onclick = hideModal;
    modalContent.appendChild(closeButton);

    const title = document.createElement('h2');
    title.textContent = 'System Prompt Manager';
    modalContent.appendChild(title);

    // Prompt List Section
    const listSection = document.createElement('div');
    listSection.className = `${AIPM_PREFIX}-modal-section`;
    const listTitle = document.createElement('h3');
    listTitle.textContent = 'Saved Prompts';
    listSection.appendChild(listTitle);
    promptListElement = document.createElement('ul');
    promptListElement.className = `${AIPM_PREFIX}-prompt-list`;
    listSection.appendChild(promptListElement);
    modalContent.appendChild(listSection);

    // Add/Edit Form Section
    const formSection = document.createElement('div');
    formSection.className = `${AIPM_PREFIX}-modal-section`;
    const formTitle = document.createElement('h3');
    formTitle.id = `${AIPM_PREFIX}-form-title`;
    formTitle.textContent = 'Add New Prompt';
    formSection.appendChild(formTitle);

    addEditForm = document.createElement('form');
    addEditForm.id = `${AIPM_PREFIX}-add-edit-form`;
    addEditForm.className = `${AIPM_PREFIX}-add-edit-form`;
    addEditForm.onsubmit = handleSavePrompt;

    editModeIndicator = document.createElement('p');
    editModeIndicator.className = `${AIPM_PREFIX}-edit-mode-indicator`;
    editModeIndicator.style.display = 'none'; // Hide initially
    addEditForm.appendChild(editModeIndicator);

    const labelLabel = document.createElement('label');
    labelLabel.setAttribute('for', `${AIPM_PREFIX}-prompt-label`);
    labelLabel.textContent = 'Label:';
    promptLabelInput = document.createElement('input');
    promptLabelInput.type = 'text';
    promptLabelInput.id = `${AIPM_PREFIX}-prompt-label`;
    promptLabelInput.placeholder = 'Short name for the prompt';
    promptLabelInput.required = true;
    addEditForm.appendChild(labelLabel);
    addEditForm.appendChild(promptLabelInput);

    const textLabel = document.createElement('label');
    textLabel.setAttribute('for', `${AIPM_PREFIX}-prompt-text`);
    textLabel.textContent = 'Prompt Text:';
    promptTextInput = document.createElement('textarea');
    promptTextInput.id = `${AIPM_PREFIX}-prompt-text`;
    promptTextInput.placeholder = 'Enter the system prompt here...';
    promptTextInput.required = true;
    addEditForm.appendChild(textLabel);
    addEditForm.appendChild(promptTextInput);

    const formButtonsContainer = document.createElement('div');
    formButtonsContainer.className = `${AIPM_PREFIX}-form-buttons`;

    saveButton = document.createElement('button');
    saveButton.type = 'submit';
    saveButton.textContent = 'Save Prompt';
    formButtonsContainer.appendChild(saveButton);

    cancelEditButton = document.createElement('button');
    cancelEditButton.type = 'button'; // Important: prevent form submission
    cancelEditButton.textContent = 'Cancel Edit';
    cancelEditButton.className = `${AIPM_PREFIX}-cancel-edit-button`;
    cancelEditButton.style.display = 'none'; // Hide initially
    cancelEditButton.onclick = cancelEditMode;
    formButtonsContainer.appendChild(cancelEditButton);

    addEditForm.appendChild(formButtonsContainer);

    formSection.appendChild(addEditForm);
    modalContent.appendChild(formSection);

    modalOverlay.appendChild(modalContent);
    document.body.appendChild(modalOverlay);

    // Close modal if clicking outside the content area
    modalOverlay.addEventListener('click', hideModal);

    console.log("AIPM: Modal injected.");
}

// --- Modal Visibility ---

function toggleModal() {
    if (!modalOverlay) {
        console.error("AIPM: Modal not found!");
        return;
    }
    if (modalOverlay.style.display === 'none') {
        showModal();
    } else {
        hideModal();
    }
}

function showModal() {
    if (!modalOverlay) return;
    loadAndRenderPrompts(); // Refresh prompt list every time modal is shown
    modalOverlay.style.display = 'flex';
    console.log("AIPM: Modal shown.");
}

function hideModal() {
    if (!modalOverlay) return;
    cancelEditMode(); // Ensure we exit edit mode if modal is closed
    modalOverlay.style.display = 'none';
    console.log("AIPM: Modal hidden.");
}

// --- Storage Interaction ---

async function getPrompts() {
    try {
        const result = await chrome.storage.local.get([STORAGE_KEY]);
        return result[STORAGE_KEY] || [];
    } catch (error) {
        console.error("AIPM: Error retrieving prompts:", error);
        return [];
    }
}

async function savePrompts(prompts) {
    try {
        await chrome.storage.local.set({ [STORAGE_KEY]: prompts });
        console.log("AIPM: Prompts saved.");
    } catch (error) {
        console.error("AIPM: Error saving prompts:", error);
        alert("Error saving prompts. See console for details.");
    }
}

// --- Prompt Management ---

async function loadAndRenderPrompts() {
    if (!promptListElement) return;

    const prompts = await getPrompts();
    promptListElement.innerHTML = ''; // Clear existing list

    if (prompts.length === 0) {
        promptListElement.innerHTML = '<li style="padding: 10px; color: #5f6368; font-style: italic;">No prompts saved yet.</li>';
        return;
    }

    prompts.forEach(prompt => {
        const listItem = document.createElement('li');
        listItem.className = `${AIPM_PREFIX}-prompt-item`;
        listItem.dataset.id = prompt.id;

        const detailsDiv = document.createElement('div');
        detailsDiv.className = `${AIPM_PREFIX}-prompt-item-details`;

        const labelSpan = document.createElement('span');
        labelSpan.className = `${AIPM_PREFIX}-prompt-label`;
        labelSpan.textContent = prompt.label;
        labelSpan.title = prompt.label; // Show full label on hover
        detailsDiv.appendChild(labelSpan);

        const textPreviewSpan = document.createElement('span');
        textPreviewSpan.className = `${AIPM_PREFIX}-prompt-text-preview`;
        // Show first ~50 chars as preview
        textPreviewSpan.textContent = prompt.text.substring(0, 50) + (prompt.text.length > 50 ? '...' : '');
        textPreviewSpan.title = prompt.text; // Show full text on hover
        detailsDiv.appendChild(textPreviewSpan);

        listItem.appendChild(detailsDiv);

        const actionsDiv = document.createElement('div');
        actionsDiv.className = `${AIPM_PREFIX}-prompt-actions`;

        const insertButton = document.createElement('button');
        insertButton.textContent = 'Insert';
        insertButton.className = `${AIPM_PREFIX}-insert-button`;
        insertButton.title = "Insert this prompt into System Instructions";
        insertButton.onclick = () => handleInsertPrompt(prompt.text);
        actionsDiv.appendChild(insertButton);

        const copyButton = document.createElement('button');
        copyButton.textContent = 'Copy';
        copyButton.className = `${AIPM_PREFIX}-copy-button`;
        copyButton.title = "Copy prompt text to clipboard";
        copyButton.onclick = (e) => handleCopyPrompt(e.target, prompt.text);
        actionsDiv.appendChild(copyButton);

        const editButton = document.createElement('button');
        editButton.textContent = 'Edit';
        editButton.className = `${AIPM_PREFIX}-edit-button`;
        editButton.title = "Edit this prompt";
        editButton.onclick = () => handleEditPrompt(prompt);
        actionsDiv.appendChild(editButton);

        const deleteButton = document.createElement('button');
        deleteButton.textContent = 'Delete';
        deleteButton.className = `${AIPM_PREFIX}-delete-button`;
        deleteButton.title = "Delete this prompt";
        deleteButton.onclick = () => handleDeletePrompt(prompt.id);
        actionsDiv.appendChild(deleteButton);

        listItem.appendChild(actionsDiv);
        promptListElement.appendChild(listItem);
    });
}

async function handleSavePrompt(event) {
    event.preventDefault(); // Prevent default form submission

    const label = promptLabelInput.value.trim();
    const text = promptTextInput.value.trim();

    if (!label || !text) {
        alert("Please provide both a label and text for the prompt.");
        return;
    }

    const prompts = await getPrompts();

    if (editingPromptId) {
        // Update existing prompt
        const promptIndex = prompts.findIndex(p => p.id === editingPromptId);
        if (promptIndex > -1) {
            prompts[promptIndex].label = label;
            prompts[promptIndex].text = text;
            console.log(`AIPM: Prompt updated (ID: ${editingPromptId})`);
        } else {
            console.error(`AIPM: Prompt with ID ${editingPromptId} not found for update.`);
            alert("Error: Could not find the prompt to update.");
            cancelEditMode();
            return;
        }
    } else {
        // Add new prompt
        const newPrompt = {
            id: Date.now().toString(), // Simple unique ID
            label: label,
            text: text
        };
        prompts.push(newPrompt);
        console.log("AIPM: New prompt added.");
    }

    await savePrompts(prompts);
    resetForm(); // Also cancels edit mode
    loadAndRenderPrompts(); // Refresh the list
}

function handleEditPrompt(prompt) {
    editingPromptId = prompt.id;
    promptLabelInput.value = prompt.label;
    promptTextInput.value = prompt.text;
    saveButton.textContent = 'Update Prompt';
    document.getElementById(`${AIPM_PREFIX}-form-title`).textContent = 'Edit Prompt';

    // Show editing indicator and cancel button
    editModeIndicator.textContent = `Editing prompt: "${prompt.label}"`;
    editModeIndicator.style.display = 'block';
    cancelEditButton.style.display = 'inline-block';

    // Scroll form into view if needed
    addEditForm.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    promptLabelInput.focus();
    console.log(`AIPM: Editing prompt ID: ${editingPromptId}`);
}

function cancelEditMode() {
    editingPromptId = null;
    saveButton.textContent = 'Save Prompt';
    document.getElementById(`${AIPM_PREFIX}-form-title`).textContent = 'Add New Prompt';
    editModeIndicator.style.display = 'none';
    cancelEditButton.style.display = 'none';
    if (addEditForm) {
       addEditForm.reset(); // Clears the form fields
    }
    console.log("AIPM: Edit mode cancelled.");
}

function resetForm() {
    cancelEditMode(); // Call cancelEditMode which includes form reset
}

async function handleDeletePrompt(promptId) {
    if (!confirm("Are you sure you want to delete this prompt?")) {
        return;
    }

    let prompts = await getPrompts();
    prompts = prompts.filter(p => p.id !== promptId);
    await savePrompts(prompts);
    console.log(`AIPM: Prompt deleted (ID: ${promptId})`);
    loadAndRenderPrompts(); // Refresh the list
    cancelEditMode(); // Ensure form is reset if the deleted prompt was being edited
}

function handleCopyPrompt(buttonElement, text) {
    navigator.clipboard.writeText(text).then(() => {
        console.log("AIPM: Prompt copied to clipboard.");
        const originalText = buttonElement.textContent;
        buttonElement.textContent = 'Copied!';
        buttonElement.disabled = true;
        setTimeout(() => {
            buttonElement.textContent = originalText;
            buttonElement.disabled = false;
        }, 1500); // Revert after 1.5 seconds
    }).catch(err => {
        console.error('AIPM: Failed to copy prompt: ', err);
        alert("Failed to copy prompt. See console for details.");
    });
}

function handleInsertPrompt(text) {
    const textarea = document.querySelector(TARGET_TEXTAREA_SELECTOR);
    if (textarea) {
        textarea.value = text;
        // Dispatch events to ensure AI Studio recognizes the change (important for frameworks like Angular)
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
        textarea.dispatchEvent(new Event('change', { bubbles: true }));
        console.log("AIPM: Prompt inserted into textarea.");
        textarea.focus(); // Set focus to the textarea
         textarea.scrollTop = 0; // Scroll to top of textarea
        hideModal(); // Close modal after insertion
    } else {
        console.error(`AIPM: Target textarea ('${TARGET_TEXTAREA_SELECTOR}') not found.`);
        alert("Error: Could not find the 'System instructions' textarea on the page.");
    }
}

// --- Start the process ---
// Need to wait for the page elements to be potentially ready
if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
} else {
    init();
}