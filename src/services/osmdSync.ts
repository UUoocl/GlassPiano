// OpenSheetMusicDisplay typings are complex, we'll use a loose interface for the cursor
export interface Cursor {
  reset(): void;
  next(): void;
  show(): void;
  hide(): void;
  GNotesUnderCursor(): any[];
}

export const STAFF_COLORS = {
  NEXT: '#ef4444',      // Red: next note to play
  HOVER: '#f97316',     // Orange: finger over target note
  COMPLETE: '#22c55e',  // Green: completed note
  DEFAULT: '#000000',   // Default black for reset
} as const;

export class OSMDSyncManager {
  private currentCursorIndex: number = -1;
  private coloredNotes: any[] = [];

  private paintNotes(notes: any[] | undefined, color: string) {
    if (!notes) return;
    notes.forEach((note: any) => {
      const svgElement = note.getSVGGElement?.();
      if (svgElement) {
        const noteheads = svgElement.querySelectorAll('.vf-notehead path');
        const stems = svgElement.querySelectorAll('.vf-stem rect, .vf-stem path');
        noteheads.forEach((nh: any) => (nh.style.fill = color));
        stems.forEach((s: any) => (s.style.fill = color));
      }
      note.NoteheadColor = color;
      note.StemColor = color;
      if (!this.coloredNotes.includes(note)) {
        this.coloredNotes.push(note);
      }
    });
  }

  public syncCursor(cursor: Cursor, targetIndex: number) {
    if (this.currentCursorIndex === -1 || targetIndex < this.currentCursorIndex) {
      // Reset previously painted notes when restarting or seeking backwards
      this.paintNotes(this.coloredNotes, STAFF_COLORS.DEFAULT);
      this.coloredNotes = [];

      cursor.reset();
      for (let i = 0; i < targetIndex; i++) {
        this.paintNotes(cursor.GNotesUnderCursor(), STAFF_COLORS.COMPLETE);
        cursor.next();
      }
      this.currentCursorIndex = targetIndex;
    } else if (targetIndex > this.currentCursorIndex) {
      // Mark passed notes as complete (green) while advancing
      const difference = targetIndex - this.currentCursorIndex;
      for (let i = 0; i < difference; i++) {
        this.paintNotes(cursor.GNotesUnderCursor(), STAFF_COLORS.COMPLETE);
        cursor.next();
      }
      this.currentCursorIndex = targetIndex;
    }
  }

  public updateNoteColor(cursor: Cursor, isFingerOver: boolean) {
    const color = isFingerOver ? STAFF_COLORS.HOVER : STAFF_COLORS.NEXT;
    this.paintNotes(cursor.GNotesUnderCursor(), color);
  }

  public getVerticalOffset(cursor: Cursor, container: HTMLElement): number | null {
    const notes = cursor.GNotesUnderCursor();
    if (notes && notes.length > 0) {
      const firstNote = notes[0];
      const svgElement = firstNote.getSVGGElement();
      if (svgElement) {
        const noteRect = svgElement.getBoundingClientRect();
        const containerRect = container.getBoundingClientRect();
        return noteRect.top - containerRect.top + container.scrollTop;
      }
    }
    return null;
  }
}
