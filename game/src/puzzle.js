// puzzle.js — PuzzleSystem: grade-1 riddles from Nhôn & Chôn, saved answers, retry on wrong
'use strict';
(function () {
  const QUESTIONS = [
    { id: 'q1', asker: 'nhon', q: '1 + 1 bằng mấy?', options: ['11', '2', '3', 'Một cặp đôi'], answer: 1,
      wrong: ['Nhôn: "11 á? Cậu ghép số như ghép block à?"', 'Chôn: "Sai rồi! Đếm ngón tay đi, tớ cho mượn hai ngón."'] },
    { id: 'q2', asker: 'chon', q: 'Con gì có bốn chân và biết sủa?', options: ['Con gà', 'Con cá', 'Con chó', 'Chôn khi đói'], answer: 2,
      wrong: ['Chôn: "Gà mà sủa thì tớ bỏ nghề ra đố luôn!"', 'Nhôn: "Sai! Con đó chỉ biết bơi thôi."'] },
    { id: 'q3', asker: 'nhon', q: '5 - 2 bằng mấy?', options: ['3', '7', '52', '0'], answer: 0,
      wrong: ['Nhôn: "Trừ chứ không phải cộng! Tỉnh lại đi Dôn!"', 'Chôn: "52?! Cậu vừa dán hai số lại với nhau à?"'] },
    { id: 'q4', asker: 'chon', q: 'Màu của cỏ thường là màu gì?', options: ['Màu tím như Chôn', 'Màu xanh', 'Màu đỏ', 'Trong suốt'], answer: 1,
      wrong: ['Chôn: "Tím là màu của TỚ, không phải của cỏ!"', 'Nhôn: "Nhìn xuống chân cậu đi... cỏ đó!"'] },
    { id: 'q5', asker: 'nhon', q: 'Một tuần có bao nhiêu ngày?', options: ['5', '10', '7', 'Tuỳ hôm có thi hay không'], answer: 2,
      wrong: ['Nhôn: "Chỉ có 5 ngày thì cuối tuần ở đâu ra?"', 'Chôn: "Sai! Nhưng tớ cũng ước được nghỉ nhiều vậy."'] }
  ];
  const PRAISE = ['Nhôn: "Hừm... đúng rồi. Lần này thôi nhé."', 'Chôn: "Chính xác! Cậu thông minh hơn tớ tưởng... một chút."', 'Nhôn: "Đúng! Đáng ghét thật."', 'Chôn: "Ối, lại đúng! Ai cho cậu đáp án vậy?"'];

  class PuzzleSystem {
    constructor(game) { this.game = game; this.open = false; this.questions = QUESTIONS; this.wrongCount = 0; }
    correctCount() { const a = this.game.state.puzzleAnswers; return QUESTIONS.filter(q => a[q.id] === true).length; }
    allCorrect() { return this.correctCount() === QUESTIONS.length; }
    current() { const a = this.game.state.puzzleAnswers; return QUESTIONS.find(q => a[q.id] !== true); }
    // returns {correct, done}
    answer(qid, idx) {
      const q = QUESTIONS.find(x => x.id === qid); if (!q) return { correct: false };
      if (this.game.state.puzzleAnswers[qid] === true) return { correct: true, already: true };
      const ok = idx === q.answer;
      if (ok) this.game.state.puzzleAnswers[qid] = true;
      else this.wrongCount++;
      return { correct: ok, done: this.allCorrect() };
    }
    show() {
      const g = this.game; const ui = g.ui;
      const q = this.current();
      if (!q) { ui.closeModal('puzzle'); return; }
      this.open = true;
      const m = G.$('puzzle');
      G.$('pzProgress').textContent = `Câu ${this.correctCount() + 1}/5`;
      G.$('pzAsker').src = G.portraitURL(q.asker);
      G.$('pzAskerName').textContent = G.CHAR_SPECS[q.asker].name + ' hỏi:';
      G.$('pzQuestion').textContent = q.q;
      G.$('pzFeedback').textContent = ''; G.$('pzFeedback').className = 'pz-feedback';
      const box = G.$('pzOptions'); box.innerHTML = '';
      q.options.forEach((o, i) => {
        const b = G.el('button', 'mc-btn', String.fromCharCode(65 + i) + '. ' + G.esc(o));
        b.onclick = () => this.pick(q, i, b);
        box.appendChild(b);
      });
      ui.openModal('puzzle');
      void m;
    }
    pick(q, i, btn) {
      const g = this.game, fb = G.$('pzFeedback');
      const r = this.answer(q.id, i);
      if (r.correct) {
        btn.classList.add('ok'); g.audio.play('correct');
        fb.textContent = PRAISE[Math.floor(Math.random() * PRAISE.length)]; fb.className = 'pz-feedback ok';
        g.quests.notify('puzzle:correct');
        g.saveNow('puzzle');
        for (const b of G.$('pzOptions').children) b.disabled = true;
        const npc = g.npcs.get(q.asker); if (npc) { npc.char.trigger('hit'); }
        setTimeout(() => { if (!this.open) return; if (r.done) { this.close(); g.events.emit('puzzleSolved'); } else this.show(); }, 1300);
      } else {
        btn.classList.add('bad'); btn.disabled = true; g.audio.play('wrong');
        fb.textContent = q.wrong[this.wrongCount % q.wrong.length] + ' Thử lại nhé!'; fb.className = 'pz-feedback bad';
        const npc = g.npcs.get(q.asker === 'nhon' ? 'chon' : 'nhon'); if (npc) npc.char.setAnim('celebrate'), setTimeout(() => npc.char.setAnim('idle'), 1500);
      }
    }
    close() { this.open = false; this.game.ui.closeModal('puzzle'); }
  }
  G.PuzzleSystem = PuzzleSystem;
  G.PUZZLE_QUESTIONS = QUESTIONS;
})();
