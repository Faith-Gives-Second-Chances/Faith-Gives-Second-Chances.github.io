(function () {
  "use strict";

  var POINTS_NOTE = "Each question can earn points once. Scores stay private to you.";
  var state = {
    session: null,
    profile: null,
    status: null,
    view: "home",
    index: 0,
    lastResult: null,
    busy: false
  };

  function missingFeature(error) {
    var message = ((error && error.message) || "") + " " + ((error && error.code) || "");
    return /could not find the (table|function)|schema cache|does not exist|PGRST202|PGRST205|42883|42P01/i.test(message);
  }

  function getClient() {
    var cfg = window.F2C_AUTH_CONFIG || {};
    var key = cfg.SUPABASE_PUBLISHABLE_KEY || cfg.SUPABASE_ANON_KEY || "";
    if (!cfg.SUPABASE_URL || !key || !window.supabase || !window.supabase.createClient) return null;
    if (!window.__f2cTriviaClient) {
      window.__f2cTriviaClient = window.supabase.createClient(String(cfg.SUPABASE_URL).trim(), String(key).trim(), {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      });
    }
    return window.__f2cTriviaClient;
  }

  function approved(profile) {
    if (!profile) return false;
    if (profile.role === "admin") return true;
    return !!profile.assigned_role;
  }

  function root() {
    return document.getElementById("trivia-root");
  }

  function hide() {
    var box = root();
    if (!box) return;
    box.hidden = true;
    box.replaceChildren();
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function button(label, onClick) {
    var node = document.createElement("button");
    node.type = "button";
    node.className = "button";
    node.textContent = label;
    node.addEventListener("click", onClick);
    return node;
  }

  async function rpc(name, args) {
    var supabase = getClient();
    if (!supabase) return { error: { message: "Trivia is not connected." } };
    return supabase.rpc(name, args || {});
  }

  async function loadStatus() {
    var result = await rpc("trivia_status");
    if (result.error) return result;
    state.status = result.data || null;
    return result;
  }

  function currentQuestion() {
    var questions = (state.status && state.status.questions) || [];
    return questions[state.index] || null;
  }

  function unansweredIndex() {
    var questions = (state.status && state.status.questions) || [];
    for (var i = 0; i < questions.length; i += 1) {
      if (!questions[i].answered) return i;
    }
    return questions.length ? questions.length - 1 : 0;
  }

  function renderHome(panel) {
    var points = (state.status && state.status.total_points) || 0;
    panel.appendChild(el("p", "muted trivia-draft", "Sample draft for review"));
    panel.appendChild(el("p", "", "A short, private round of faith and recovery questions. This game does not send messages or post into conversations."));
    var meta = el("div", "trivia-meta");
    var score = el("span", "status", points + " points");
    meta.appendChild(score);
    panel.appendChild(meta);
    panel.appendChild(el("p", "muted", POINTS_NOTE));
    var actions = el("div", "trivia-actions");
    var openRound = state.status && state.status.round_id && state.status.questions && state.status.questions.length && !state.status.round_finished;
    var unfinished = openRound && state.status.questions.some(function (q) { return !q.answered; });
    actions.appendChild(button(unfinished ? "Continue round" : "Start a round of 5", async function () {
      if (unfinished) {
        state.view = "play";
        state.index = unansweredIndex();
        state.lastResult = null;
        render();
        return;
      }
      await startRound();
    }));
    actions.appendChild(button("View rewards", function () {
      state.view = "rewards";
      render();
    }));
    panel.appendChild(actions);
  }

  function renderPlay(panel) {
    var question = currentQuestion();
    panel.appendChild(el("p", "muted trivia-draft", "Sample draft for review"));
    if (!question) {
      if (state.lastResult) {
        var fallback = el("div", "form-message trivia-result" + (state.lastResult.is_correct ? " ok" : " error"));
        fallback.appendChild(el("p", "", state.lastResult.is_correct ? "That is right." : "That is not the answer this time."));
        if (state.lastResult.explanation) fallback.appendChild(el("p", "", state.lastResult.explanation));
        fallback.appendChild(el("p", "", "Points earned: " + (state.lastResult.points_awarded || 0)));
        panel.appendChild(fallback);
        var doneActions = el("div", "trivia-actions");
        doneActions.appendChild(button("See round total", function () {
          state.view = "summary";
          render();
        }));
        panel.appendChild(doneActions);
        return;
      }
      panel.appendChild(el("p", "", "This round is not ready yet."));
      return;
    }
    var total = ((state.status && state.status.questions) || []).length || 5;
    panel.appendChild(el("p", "kicker", "Question " + (state.index + 1) + " of " + total));
    panel.appendChild(el("p", "muted", question.category === "bible" ? "Bible knowledge" : "Recovery and healthy living"));
    panel.appendChild(el("h3", "", question.prompt));
    var list = el("div", "trivia-choices");
    ["a", "b", "c", "d"].forEach(function (key) {
      var choice = document.createElement("button");
      choice.type = "button";
      choice.className = "trivia-choice";
      choice.textContent = question.choices[key];
      var answered = !!(question.answered || state.lastResult);
      if (answered) {
        choice.disabled = true;
        var correct = (state.lastResult && state.lastResult.correct_choice) || question.correct_choice;
        var chosen = (state.lastResult && state.lastResult.chosen_choice) || question.chosen_choice;
        if (key === correct) choice.classList.add("is-correct");
        if (key === chosen && key !== correct) choice.classList.add("is-wrong");
      } else {
        choice.addEventListener("click", function () {
          submitAnswer(question.id, key);
        });
      }
      list.appendChild(choice);
    });
    panel.appendChild(list);

    var result = state.lastResult;
    if (!result && question.answered) {
      result = {
        is_correct: question.is_correct,
        explanation: question.explanation,
        points_awarded: question.points_awarded,
        already_answered: true
      };
    }
    if (result) {
      var box = el("div", "form-message trivia-result" + (result.is_correct ? " ok" : " error"));
      var line = result.is_correct ? "That is right." : "That is not the answer this time.";
      if (result.already_answered) line += " Points were already settled for this question.";
      box.appendChild(el("p", "", line));
      if (result.explanation) box.appendChild(el("p", "", result.explanation));
      box.appendChild(el("p", "", "Points earned: " + (result.points_awarded || 0)));
      panel.appendChild(box);
      var actions = el("div", "trivia-actions");
      var questions = state.status.questions || [];
      var last = state.index >= questions.length - 1;
      var roundDone = questions.length && questions.every(function (q) { return q.answered; });
      if (!last) {
        actions.appendChild(button("Next question", function () {
          state.index += 1;
          state.lastResult = null;
          render();
        }));
      } else if (roundDone) {
        actions.appendChild(button("See round total", function () {
          state.view = "summary";
          render();
        }));
      }
      panel.appendChild(actions);
    }
  }

  function renderSummary(panel) {
    var roundPoints = (state.status && state.status.round_points) || 0;
    var total = (state.status && state.status.total_points) || 0;
    panel.appendChild(el("p", "muted trivia-draft", "Sample draft for review"));
    panel.appendChild(el("h3", "", "Round complete"));
    panel.appendChild(el("p", "", "You earned " + roundPoints + " points in this round."));
    panel.appendChild(el("p", "", "Your private total is " + total + " points. This total stays with you after you reload the page."));
    var actions = el("div", "trivia-actions");
    actions.appendChild(button("View rewards", function () {
      state.view = "rewards";
      render();
    }));
    actions.appendChild(button("Start another round", startRound));
    actions.appendChild(button("Back to trivia home", function () {
      state.view = "home";
      render();
    }));
    panel.appendChild(actions);
  }

  function renderRewards(panel) {
    panel.appendChild(el("p", "muted trivia-draft", "Sample draft for review"));
    panel.appendChild(el("h3", "", "Rewards"));
    panel.appendChild(el("p", "", "These sample badges and milestones unlock with points. They are not cash, gift cards, or prizes of chance."));
    panel.appendChild(el("p", "status", ((state.status && state.status.total_points) || 0) + " points"));
    var list = el("div", "trivia-rewards");
    ((state.status && state.status.rewards) || []).forEach(function (reward) {
      var card = el("article", "trivia-reward");
      card.appendChild(el("h3", "", reward.title));
      card.appendChild(el("span", "status", reward.unlocked ? "Unlocked" : ("Unlocks at " + reward.points_required + " points")));
      card.appendChild(el("p", "", reward.description));
      list.appendChild(card);
    });
    panel.appendChild(list);
    var actions = el("div", "trivia-actions");
    actions.appendChild(button("Back to trivia home", function () {
      state.view = "home";
      render();
    }));
    panel.appendChild(actions);
  }

  function render() {
    var box = root();
    if (!box) return;
    box.hidden = false;
    box.replaceChildren();
    var launch = el("div", "trivia-launch");
    launch.appendChild(button(state.view === "closed" || !state.view ? "Open Trivia" : "Trivia", function () {
      if (state.view === "closed") {
        state.view = "home";
        render();
      }
    }));
    if (state.view !== "closed") {
      launch.appendChild(button("Close Trivia", function () {
        state.view = "closed";
        render();
      }));
    }
    box.appendChild(launch);
    if (state.view === "closed") return;

    var panel = el("div", "trivia-panel");
    var card = el("article", "section-card");
    var title = el("h3", "", "Trivia");
    card.appendChild(title);
    if (state.view === "rewards") renderRewards(card);
    else if (state.view === "summary") renderSummary(card);
    else if (state.view === "play") renderPlay(card);
    else renderHome(card);
    panel.appendChild(card);
    box.appendChild(panel);
  }

  async function startRound() {
    if (state.busy) return;
    state.busy = true;
    var result = await rpc("trivia_start_round");
    state.busy = false;
    if (result.error) {
      if (missingFeature(result.error)) hide();
      return;
    }
    state.status = result.data;
    state.view = "play";
    state.index = 0;
    state.lastResult = null;
    render();
  }

  async function submitAnswer(questionId, choice) {
    if (state.busy || !state.status || !state.status.round_id) return;
    state.busy = true;
    var result = await rpc("trivia_submit_answer", {
      p_round_id: state.status.round_id,
      p_question_id: questionId,
      p_choice: choice
    });
    state.busy = false;
    if (result.error) return;
    state.lastResult = result.data;
    await loadStatus();
    var questions = (state.status && state.status.questions) || [];
    if (questions[state.index]) {
      questions[state.index].answered = true;
      questions[state.index].chosen_choice = result.data.chosen_choice;
      questions[state.index].is_correct = result.data.is_correct;
      questions[state.index].points_awarded = result.data.points_awarded;
      questions[state.index].explanation = result.data.explanation;
      questions[state.index].correct_choice = result.data.correct_choice;
    }
    render();
  }

  async function mount(session, profileInfo) {
    var messenger = document.getElementById("messenger");
    var box = root();
    if (!box || !messenger || messenger.hidden) {
      hide();
      return;
    }
    if (!session || !profileInfo || !approved(profileInfo.profile)) {
      hide();
      return;
    }
    state.session = session;
    state.profile = profileInfo.profile;
    var result = await loadStatus();
    if (result.error) {
      hide();
      return;
    }
    state.view = "closed";
    if (state.status && state.status.round_id && (state.status.questions || []).some(function (q) { return !q.answered; })) {
      state.view = "closed";
    }
    render();
  }

  window.F2CTrivia = { mount: mount };
})();
