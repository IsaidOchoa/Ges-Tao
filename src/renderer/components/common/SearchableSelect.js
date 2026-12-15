import "./../../styles/components/_searchableSelect.css";

export class SearchableSelect {
  constructor(select, { placeholder = "Buscar..." } = {}) {
    if (!select || select.tagName !== "SELECT") {
      throw new Error("SearchableSelect requiere un elemento SELECT.");
    }

    this.select = select;
    this.placeholder = placeholder;
    this.isOpen = false;
    this.activeIndex = -1;

    this.wrapper = document.createElement("div");
    this.wrapper.className = "searchable-select";

    this.input = document.createElement("input");
    this.input.type = "text";
    this.input.className = "chips-search searchable-select-input";
    this.input.placeholder = placeholder;
    this.input.autocomplete = "off";
    this.input.setAttribute("role", "combobox");
    this.input.setAttribute("aria-autocomplete", "list");
    this.input.setAttribute("aria-expanded", "false");

    this.dropdown = document.createElement("div");
    this.dropdown.className = "chips-dropdown searchable-select-dropdown hidden";
    this.dropdown.setAttribute("role", "listbox");

    this.wrapper.append(this.input, this.dropdown);

    select.parentNode.insertBefore(this.wrapper, select);
    this.wrapper.appendChild(select);

    select.classList.add("searchable-select-native");
    select.tabIndex = -1;
    select.setAttribute("aria-hidden", "true");

    this._handleInput = () => {
      this.activeIndex = -1;
      this._renderOptions();
      this._open();
    };

    this._handleFocus = () => {
      this.input.value = "";
      this.activeIndex = -1;
      this._renderOptions();
      this._open();
    };

    this._handleKeydown = (event) => this._onKeydown(event);

    this._handleChange = () => this.sync();

    this._handleOutsideClick = (event) => {
      if (!this.wrapper.contains(event.target)) {
        this._close();
        this.sync();
      }
    };

    this.input.addEventListener("input", this._handleInput);
    this.input.addEventListener("focus", this._handleFocus);
    this.input.addEventListener("keydown", this._handleKeydown);
    this.select.addEventListener("change", this._handleChange);
    document.addEventListener("mousedown", this._handleOutsideClick);

    this.observer = new MutationObserver(() => {
      this.sync(true);
    });

    this.observer.observe(select, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["disabled", "label"],
    });

    this.sync();
  }

  _getOptions() {
    return [...this.select.options].filter(
      (option) => option.value !== "" && !option.disabled
    );
  }

  _renderOptions() {
    const query = this.input.value.trim().toLowerCase();

    const options = this._getOptions().filter((option) =>
      option.textContent.trim().toLowerCase().includes(query)
    );

    this.dropdown.replaceChildren();
    this.activeIndex = Math.min(
      this.activeIndex,
      options.length - 1
    );

    if (!options.length) {
      const empty = document.createElement("div");
      empty.className = "dd-empty";
      empty.textContent = "No se encontraron resultados.";
      this.dropdown.appendChild(empty);
      return;
    }

    options.forEach((option, index) => {
      const item = document.createElement("div");
      item.className = "dd-item";
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", "false");
      item.textContent = option.textContent.trim();

      item.addEventListener("mousedown", (event) => {
        event.preventDefault();
        this._selectOption(option);
      });

      if (index === this.activeIndex) {
        item.classList.add("active");
        item.setAttribute("aria-selected", "true");
      }

      this.dropdown.appendChild(item);
    });
  }

  _selectOption(option) {
    this.select.value = option.value;
    this.select.dispatchEvent(
      new Event("change", { bubbles: true })
    );

    this.input.value = option.textContent.trim();
    this._close();
    this.input.blur();
  }

  _onKeydown(event) {
    const items = [...this.dropdown.querySelectorAll(".dd-item")];

    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!this.isOpen) this._open();

      this.activeIndex = Math.min(
        this.activeIndex + 1,
        items.length - 1
      );

      this._updateActiveItem();
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      this.activeIndex = Math.max(this.activeIndex - 1, 0);
      this._updateActiveItem();
    }

    if (event.key === "Enter" && this.activeIndex >= 0) {
      event.preventDefault();
      const option = this._getFilteredOptions()[this.activeIndex];
      if (option) this._selectOption(option);
    }

    if (event.key === "Escape") {
      this._close();
      this.sync();
      this.input.blur();
    }
  }

  _getFilteredOptions() {
    const query = this.input.value.trim().toLowerCase();

    return this._getOptions().filter((option) =>
      option.textContent.trim().toLowerCase().includes(query)
    );
  }

  _updateActiveItem() {
    const items = this.dropdown.querySelectorAll(".dd-item");

    items.forEach((item, index) => {
      const active = index === this.activeIndex;
      item.classList.toggle("active", active);
      item.setAttribute("aria-selected", String(active));
    });

    items[this.activeIndex]?.scrollIntoView({ block: "nearest" });
  }

  _open() {
    if (this.select.disabled) return;

    this.isOpen = true;
    this.dropdown.classList.remove("hidden");
    this.input.setAttribute("aria-expanded", "true");
  }

  _close() {
    this.isOpen = false;
    this.activeIndex = -1;
    this.dropdown.classList.add("hidden");
    this.input.setAttribute("aria-expanded", "false");
  }

  sync(optionsChanged = false) {
    this.input.disabled = this.select.disabled;

    if (document.activeElement !== this.input) {
      const selected = this.select.selectedOptions[0];
      this.input.value =
        selected && selected.value !== ""
          ? selected.textContent.trim()
          : "";
    }

    if (optionsChanged && this.isOpen) {
      this._renderOptions();
    }
  }

  destroy() {
    this.observer?.disconnect();

    this.input.removeEventListener("input", this._handleInput);
    this.input.removeEventListener("focus", this._handleFocus);
    this.input.removeEventListener("keydown", this._handleKeydown);
    this.select.removeEventListener("change", this._handleChange);
    document.removeEventListener("mousedown", this._handleOutsideClick);

    this.select.classList.remove("searchable-select-native");
    this.select.removeAttribute("aria-hidden");
    this.select.removeAttribute("tabindex");

    this.wrapper.parentNode.insertBefore(this.select, this.wrapper);
    this.wrapper.remove();
  }
}
