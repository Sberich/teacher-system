class CrystalDropdown {
    constructor(selectElement) {
        this.select = selectElement;
        this.wrapper = null;
        this.display = null;
        this.list = null;
        this.isOpen = false;
        this.init();
    }

    init() {
        this.select.style.display = 'none';
        
        this.wrapper = document.createElement('div');
        this.wrapper.className = 'crystal-dropdown-wrapper';
        this.select.parentNode.insertBefore(this.wrapper, this.select);
        this.wrapper.appendChild(this.select);

        this.display = document.createElement('div');
        this.display.className = 'crystal-dropdown-display';
        this.display.innerHTML = '<span class="crystal-text"></span><span class="material-icons-round crystal-arrow">expand_more</span>';
        this.wrapper.appendChild(this.display);

        this.list = document.createElement('div');
        this.list.className = 'crystal-dropdown-list';
        this.wrapper.appendChild(this.list);

        this.searchInput = null;
        this.renderOptions();
        this.updateDisplay();

        this.display.addEventListener('click', (e) => {
            if (this.select.disabled) return;
            e.stopPropagation();
            this.toggle();
        });

        document.addEventListener('click', (e) => {
            if (this.isOpen && !this.wrapper.contains(e.target)) this.close();
        });

        this.select.addEventListener('change', () => this.updateDisplay());
        
        const observer = new MutationObserver(() => {
            this.renderOptions();
            this.updateDisplay();
            if (this.select.disabled) {
                this.wrapper.classList.add('disabled');
            } else {
                this.wrapper.classList.remove('disabled');
            }
        });
        observer.observe(this.select, { attributes: true, childList: true, subtree: true });
    }

    renderOptions() {
        this.list.innerHTML = '';
        this.searchInput = null;
        const totalOptions = Array.from(this.select.querySelectorAll('option')).filter(o => o.value !== '').length;
        if (totalOptions > 8) {
            const searchWrap = document.createElement('div');
            searchWrap.className = 'crystal-search-box';
            const input = document.createElement('input');
            input.type = 'text';
            input.className = 'crystal-search-input';
            input.placeholder = 'พิมพ์ค้นหาชื่อ...';
            input.addEventListener('click', (e) => e.stopPropagation());
            input.addEventListener('input', () => this.filterOptions(input.value));
            searchWrap.appendChild(input);
            this.list.appendChild(searchWrap);
            this.searchInput = input;
        }

        Array.from(this.select.children).forEach(child => {
            if (child.tagName === 'OPTGROUP') {
                const groupTitle = document.createElement('div');
                groupTitle.className = 'crystal-optgroup';
                groupTitle.innerText = child.label;
                this.list.appendChild(groupTitle);
                Array.from(child.children).forEach(option => this.createOptionElement(option, groupTitle));
            } else if (child.tagName === 'OPTION') {
                this.createOptionElement(child, null);
            }
        });
    }

    createOptionElement(option, groupTitle) {
        if (option.value === '') return;
        const item = document.createElement('div');
        item.className = 'crystal-option';
        item.dataset.value = option.value;
        item.innerText = option.innerText;
        if (option.selected) item.classList.add('selected');
        if (option.disabled) item.classList.add('disabled');
        if (groupTitle) item._groupTitle = groupTitle;
        
        item.addEventListener('click', (e) => {
            e.stopPropagation();
            if (option.disabled || item.classList.contains('disabled')) return;
            this.select.value = option.value;
            this.select.dispatchEvent(new Event('change', { bubbles: true }));
            this.close();
        });
        this.list.appendChild(item);
    }

    filterOptions(query) {
        const q = (query || '').trim().toLowerCase();
        const groups = this.list.querySelectorAll('.crystal-optgroup');
        groups.forEach(g => { g.style.display = 'none'; });

        this.list.querySelectorAll('.crystal-option').forEach(item => {
            const match = !q || item.innerText.toLowerCase().includes(q);
            item.style.display = match ? '' : 'none';
            if (match && item._groupTitle) {
                item._groupTitle.style.display = '';
            }
        });
    }

    updateDisplay() {
        const selected = this.select.options[this.select.selectedIndex];
        const textSpan = this.display.querySelector('.crystal-text');
        textSpan.innerText = selected ? selected.innerText : 'กรุณาเลือก';
        if (!selected || selected.value === '') {
            textSpan.classList.add('placeholder');
        } else {
            textSpan.classList.remove('placeholder');
        }

        const items = this.list.querySelectorAll('.crystal-option');
        items.forEach(item => item.classList.remove('selected'));
        if (selected && selected.value !== '') {
            const selectedItem = Array.from(items).find(i => i.dataset.value === selected.value);
            if (selectedItem) selectedItem.classList.add('selected');
        }
    }

    toggle() {
        this.isOpen ? this.close() : this.open();
    }

    open() {
        document.querySelectorAll('.crystal-dropdown-wrapper.open').forEach(w => {
            w.classList.remove('open');
            w.querySelector('.crystal-dropdown-list').style.display = 'none';
        });
        this.isOpen = true;
        this.wrapper.classList.add('open');
        this.list.style.display = 'block';
        if (this.searchInput) {
            this.searchInput.value = '';
            this.filterOptions('');
        }
    }

    close() {
        this.isOpen = false;
        this.wrapper.classList.remove('open');
        this.list.style.display = 'none';
    }
}

window.initCrystalDropdowns = function() {
    const selects = document.querySelectorAll('#lr-teacher, #lr-type, #lr-day-period');
    selects.forEach(select => {
        if (!select.dataset.crystalized) {
            new CrystalDropdown(select);
            select.dataset.crystalized = 'true';
        }
    });
};
