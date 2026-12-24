/**
 * Drag a planned session onto another day. Works with mouse and touch (pointer
 * events, not HTML5 drag-and-drop, which phones handle poorly). Drop targets
 * are elements with `data-drop-day="YYYY-MM-DD"`; while dragging, the one under
 * the pointer gets the class `drop-over`.
 */
export interface DragToDayOptions {
	from: string;
	enabled: boolean;
	/** On touch screens, start a drag only from this element (so the page still scrolls). */
	touchHandle?: string;
	onDrop: (day: string) => void;
}

const THRESHOLD = 6;

export function dragToDay(node: HTMLElement, initial: DragToDayOptions) {
	let opts = initial;
	let start: { x: number; y: number; id: number } | null = null;
	let ghost: HTMLElement | null = null;
	let over: HTMLElement | null = null;
	let dragged = false;

	const targetAt = (x: number, y: number) =>
		(document.elementFromPoint(x, y)?.closest('[data-drop-day]') as HTMLElement | null) ?? null;

	function setOver(el: HTMLElement | null) {
		if (el === over) return;
		over?.classList.remove('drop-over');
		over = el;
		over?.classList.add('drop-over');
	}

	function down(e: PointerEvent) {
		if (!opts.enabled || e.button !== 0) return;
		if (
			e.pointerType !== 'mouse' &&
			opts.touchHandle &&
			!(e.target as Element).closest(opts.touchHandle)
		)
			return;
		start = { x: e.clientX, y: e.clientY, id: e.pointerId };
		dragged = false;
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', up);
		window.addEventListener('pointercancel', cancel);
	}

	function move(e: PointerEvent) {
		if (!start || e.pointerId !== start.id) return;
		if (!ghost) {
			if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < THRESHOLD) return;
			const r = node.getBoundingClientRect();
			ghost = node.cloneNode(true) as HTMLElement;
			ghost.classList.add('drag-ghost');
			Object.assign(ghost.style, {
				position: 'fixed',
				left: '0',
				top: '0',
				width: `${r.width}px`,
				pointerEvents: 'none',
				zIndex: '1000',
				opacity: '0.9',
				boxShadow: '0 6px 18px rgb(0 0 0 / 0.35)'
			});
			document.body.appendChild(ghost);
			node.classList.add('dragging');
			document.body.classList.add('is-dragging');
		}
		e.preventDefault();
		ghost.style.transform = `translate(${e.clientX - 20}px, ${e.clientY - 12}px)`;
		setOver(targetAt(e.clientX, e.clientY));
	}

	function finish() {
		window.removeEventListener('pointermove', move);
		window.removeEventListener('pointerup', up);
		window.removeEventListener('pointercancel', cancel);
		ghost?.remove();
		ghost = null;
		setOver(null);
		node.classList.remove('dragging');
		document.body.classList.remove('is-dragging');
		start = null;
	}

	function up(e: PointerEvent) {
		if (!start || e.pointerId !== start.id) return;
		if (ghost) {
			dragged = true;
			const day = targetAt(e.clientX, e.clientY)?.dataset.dropDay;
			if (day && day !== opts.from) opts.onDrop(day);
		}
		finish();
	}

	function cancel() {
		finish();
	}

	// a drag shouldn't also count as a click (chips are links)
	function click(e: MouseEvent) {
		if (dragged) {
			e.preventDefault();
			e.stopPropagation();
			dragged = false;
		}
	}

	// keep the browser from starting its own image/link drag
	const native = (e: DragEvent) => e.preventDefault();

	node.addEventListener('pointerdown', down);
	node.addEventListener('click', click, true);
	node.addEventListener('dragstart', native);

	return {
		update(next: DragToDayOptions) {
			opts = next;
		},
		destroy() {
			finish();
			node.removeEventListener('pointerdown', down);
			node.removeEventListener('click', click, true);
			node.removeEventListener('dragstart', native);
		}
	};
}
