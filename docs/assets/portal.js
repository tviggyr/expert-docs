document.addEventListener('click', function (event) {
    const image = event.target.closest('.md-content img');
    if (!image) return;
    event.preventDefault();
    const dialog = document.createElement('dialog');
    dialog.className = 'portal-lightbox';
    const preview = image.cloneNode();
    preview.removeAttribute('width');
    preview.removeAttribute('height');
    dialog.append(preview);
    dialog.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
});

