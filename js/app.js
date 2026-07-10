const DOM = {
  apiKey: document.getElementById('apiKey'),
  saveKey: document.getElementById('saveKey'),
  uploadZone: document.getElementById('uploadZone'),
  uploadContent: document.getElementById('uploadContent'),
  uploadPreview: document.getElementById('uploadPreview'),
  previewImage: document.getElementById('previewImage'),
  removeImage: document.getElementById('removeImage'),
  fileInput: document.getElementById('fileInput'),
  generateBtn: document.getElementById('generateBtn'),
  resultPanel: document.getElementById('resultPanel'),
  resultIframe: document.getElementById('resultIframe'),
  codeOutput: document.getElementById('codeOutput'),
  copyCode: document.getElementById('copyCode'),
  downloadCode: document.getElementById('downloadCode'),
  refreshPreview: document.getElementById('refreshPreview'),
  errorSection: document.getElementById('errorSection'),
  errorMessage: document.getElementById('errorMessage'),
  historySection: document.getElementById('historySection'),
  historyList: document.getElementById('historyList'),
  clearHistory: document.getElementById('clearHistory'),
};

let uploadedImage = null;
let activeHistoryId = null;

function loadSavedKey() {
  const saved = localStorage.getItem('gemini_key');
  if (saved) {
    DOM.apiKey.value = saved;
    return true;
  }
  return false;
}

function showToast(message, type = 'success') {
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  document.body.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add('show'));
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 400);
  }, 2500);
}

function showError(message) {
  DOM.errorSection.style.display = 'block';
  DOM.errorMessage.textContent = message;
}

function hideError() {
  DOM.errorSection.style.display = 'none';
}

function updateGenerateButton() {
  const hasKey = DOM.apiKey.value.trim().length > 0;
  const hasImage = uploadedImage !== null;
  DOM.generateBtn.disabled = !(hasKey && hasImage);
}

function imageToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function callGeminiAPI(apiKey, imageBase64, mimeType) {
  const MODEL = 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${apiKey}`;

  const prompt = `You are a CSS artist. Analyze this image and generate COMPLETE, VALID HTML + CSS code that recreates this image as CSS art.

Requirements:
- Output RAW HTML directly — NO markdown formatting, NO code fences (\`\`\`), NO backticks
- Start your response DIRECTLY with <!DOCTYPE html> or <html> or <div>
- Use ONLY HTML elements and CSS (no SVG elements, no canvas, no external images)
- Use CSS techniques: gradients (linear/radial), box-shadow, border-radius, transforms, pseudo-elements, clip-path
- The entire artwork must be inside a single <div class="art"> container
- Make it responsive and centered
- Use colors that closely match the original image
- Optimize for visual quality — make it look as close to the original as possible
- The code should be self-contained and work standalone

CRITICAL: Return ONLY the raw HTML. Do NOT wrap it in markdown code blocks or any other formatting.`;

  const body = {
    contents: [{
      parts: [
        { text: prompt },
        {
          inlineData: {
            mimeType: mimeType,
            data: imageBase64.split(',')[1]
          }
        }
      ]
    }],
    generationConfig: {
      temperature: 0.4,
      maxOutputTokens: 65536,
    }
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    const msg = err.error?.message || `HTTP ${response.status}`;
    throw new Error(msg);
  }

  const data = await response.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return text;
}

function extractHTML(text) {
  text = text.trim();
  if (text.startsWith('<!DOCTYPE') || text.startsWith('<html') || text.startsWith('<div') || text.startsWith('<style')) {
    return text;
  }
  const match = text.match(/```(?:html)?\s*([\s\S]*?)\s*```/);
  if (match) return match[1].trim();
  if (text.includes('<') && text.includes('>')) return text;
  return null;
}

function renderPreview(htmlCode) {
  const iframe = DOM.resultIframe;
  const doc = iframe.contentDocument || iframe.contentWindow.document;
  doc.open();
  doc.write(htmlCode);
  doc.close();
}

// --- Event Handlers ---

DOM.saveKey.addEventListener('click', () => {
  const key = DOM.apiKey.value.trim();
  if (key) {
    localStorage.setItem('gemini_key', key);
    showToast('API key saved');
  } else {
    showToast('Please enter a valid API key', 'error');
  }
  updateGenerateButton();
});

DOM.apiKey.addEventListener('input', updateGenerateButton);

DOM.uploadZone.addEventListener('click', (e) => {
  if (e.target.closest('.btn-icon')) return;
  DOM.fileInput.click();
});

DOM.uploadZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  DOM.uploadZone.classList.add('dragover');
});

DOM.uploadZone.addEventListener('dragleave', () => {
  DOM.uploadZone.classList.remove('dragover');
});

DOM.uploadZone.addEventListener('drop', (e) => {
  e.preventDefault();
  DOM.uploadZone.classList.remove('dragover');
  const file = e.dataTransfer.files[0];
  if (file && file.type.startsWith('image/')) {
    handleFile(file);
  }
});

DOM.fileInput.addEventListener('change', () => {
  if (DOM.fileInput.files[0]) {
    handleFile(DOM.fileInput.files[0]);
  }
});

DOM.removeImage.addEventListener('click', (e) => {
  e.stopPropagation();
  uploadedImage = null;
  DOM.uploadContent.style.display = 'block';
  DOM.uploadPreview.style.display = 'none';
  DOM.fileInput.value = '';
  DOM.resultPanel.style.display = 'none';
  updateGenerateButton();
});

async function handleFile(file) {
  if (file.size > 20 * 1024 * 1024) {
    showError('Image must be under 20MB');
    return;
  }

  try {
    const data = await imageToBase64(file);
    uploadedImage = { data, mimeType: file.type };
    DOM.previewImage.src = data;
    DOM.uploadContent.style.display = 'none';
    DOM.uploadPreview.style.display = 'flex';
    DOM.resultPanel.style.display = 'none';
    hideError();
    updateGenerateButton();
  } catch (err) {
    showError('Failed to read image file');
  }
}

DOM.generateBtn.addEventListener('click', generateArt);

DOM.copyCode.addEventListener('click', async () => {
  const code = DOM.codeOutput.textContent;
  if (!code) return;
  try {
    await navigator.clipboard.writeText(code);
    showToast('Code copied to clipboard');
  } catch {
    showToast('Failed to copy', 'error');
  }
});

DOM.downloadCode.addEventListener('click', () => {
  const code = DOM.codeOutput.textContent;
  if (!code) return;
  const blob = new Blob([code], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'css-art.html';
  a.click();
  URL.revokeObjectURL(url);
  showToast('File downloaded');
});

DOM.refreshPreview.addEventListener('click', () => {
  const code = DOM.codeOutput.textContent;
  if (code) renderPreview(code);
});

// --- History ---

const HISTORY_KEY = 'zenai_history';
const MAX_HISTORY = 30;

function getHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
  } catch {
    return [];
  }
}

function saveToHistory(imageData, mimeType, code) {
  const entry = {
    id: Date.now(),
    image: imageData,
    mimeType,
    code,
    timestamp: Date.now(),
  };
  let history = getHistory();
  history.unshift(entry);
  if (history.length > MAX_HISTORY) history = history.slice(0, MAX_HISTORY);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  return entry;
}

function deleteHistoryItem(id) {
  let history = getHistory().filter(e => e.id !== id);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  if (activeHistoryId === id) activeHistoryId = null;
  renderHistory();
}

function clearAllHistory() {
  localStorage.removeItem(HISTORY_KEY);
  activeHistoryId = null;
  renderHistory();
}

function formatDate(ts) {
  const d = new Date(ts);
  const now = new Date();
  const diff = now - d;
  if (diff < 60000) return 'just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  if (diff < 604800000) return `${Math.floor(diff / 86400000)}d ago`;
  return d.toLocaleDateString();
}

function restoreHistoryEntry(entry) {
  uploadedImage = { data: entry.image, mimeType: entry.mimeType };
  DOM.previewImage.src = entry.image;
  DOM.uploadContent.style.display = 'none';
  DOM.uploadPreview.style.display = 'flex';
  DOM.codeOutput.textContent = entry.code;
  renderPreview(entry.code);
  DOM.resultPanel.style.display = 'grid';
  activeHistoryId = entry.id;
  hideError();
  updateGenerateButton();
  renderHistory();
  DOM.resultPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderHistory() {
  const history = getHistory();
  if (history.length === 0) {
    DOM.historySection.style.display = 'none';
    return;
  }
  DOM.historySection.style.display = 'block';
  DOM.historyList.innerHTML = '';
  history.forEach(entry => {
    const item = document.createElement('div');
    item.className = 'history-item' + (entry.id === activeHistoryId ? ' active' : '');
    item.innerHTML = `
      <img class="history-thumb" src="${entry.image}" alt="">
      <div class="history-info">
        <span class="history-date">${formatDate(entry.timestamp)}</span>
        <span class="history-preview">${entry.code.slice(0, 80).replace(/\n/g, ' ')}</span>
      </div>
      <button class="btn-icon" data-delete="${entry.id}" title="Delete">✕</button>
    `;
    item.addEventListener('click', (e) => {
      if (e.target.closest('[data-delete]')) return;
      restoreHistoryEntry(entry);
    });
    const delBtn = item.querySelector('[data-delete]');
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteHistoryItem(entry.id);
    });
    DOM.historyList.appendChild(item);
  });
}

DOM.clearHistory.addEventListener('click', clearAllHistory);

// Save to history after successful generation
function onGenerationSuccess(htmlCode) {
  DOM.codeOutput.textContent = htmlCode;
  renderPreview(htmlCode);
  DOM.resultPanel.style.display = 'grid';
  DOM.resultPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });

  if (uploadedImage) {
    const entry = saveToHistory(uploadedImage.data, uploadedImage.mimeType, htmlCode);
    activeHistoryId = entry.id;
    renderHistory();
  }

  showToast('CSS art generated successfully!');
}

// Override generateArt to use onGenerationSuccess
async function generateArt() {
  if (!uploadedImage || !DOM.apiKey.value.trim()) return;

  hideError();
  DOM.generateBtn.disabled = true;
  DOM.generateBtn.querySelector('.btn-text').style.display = 'none';
  DOM.generateBtn.querySelector('.btn-loader').style.display = 'inline-flex';

  try {
    const result = await callGeminiAPI(
      DOM.apiKey.value.trim(),
      uploadedImage.data,
      uploadedImage.mimeType
    );

    const htmlCode = extractHTML(result);
    if (!htmlCode) {
      showError('Gemini did not return valid HTML code. Please try again.');
      return;
    }

    onGenerationSuccess(htmlCode);
  } catch (err) {
    showError(err.message);
    showToast(err.message, 'error');
  } finally {
    DOM.generateBtn.disabled = false;
    DOM.generateBtn.querySelector('.btn-text').style.display = 'inline';
    DOM.generateBtn.querySelector('.btn-loader').style.display = 'none';
    updateGenerateButton();
  }
}

// Enter key to generate
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !DOM.generateBtn.disabled) {
    generateArt();
  }
});

// Init
loadSavedKey();
updateGenerateButton();
renderHistory();
