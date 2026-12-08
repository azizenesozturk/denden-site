// Geri / ileri al için küçük anlık görüntü yığını.

function same(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export default class History {
  constructor(grid) {
    this.entries = [grid.slice()];
    this.index = 0;
  }

  get canUndo() {
    return this.index > 0;
  }

  get canRedo() {
    return this.index < this.entries.length - 1;
  }

  // Yeni çizime geçerken geçmişi tek kareye indirir.
  reset(grid) {
    this.entries = [grid.slice()];
    this.index = 0;
  }

  // before: işlem öncesi kareler, current: işlem sonrası kareler
  push(before, current) {
    if (same(before, current)) return false;
    if (this.index < this.entries.length - 1) this.entries.splice(this.index + 1);
    this.entries.push(current.slice());
    this.index++;
    if (this.entries.length > 60) {
      this.entries.shift();
      this.index--;
    }
    return true;
  }

  undo() {
    if (!this.canUndo) return null;
    this.index--;
    return this.entries[this.index].slice();
  }

  redo() {
    if (!this.canRedo) return null;
    this.index++;
    return this.entries[this.index].slice();
  }
}
