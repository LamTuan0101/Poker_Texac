export function openModal(modal, content, html) {
  content.innerHTML = html;
  if (!modal.open) modal.showModal();
}
