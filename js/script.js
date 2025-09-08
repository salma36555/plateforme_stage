// js/script.js
// Prototype front-only : login + 3 rôles + users/tasks + persistance via localStorage.
// NOTE: Prototype – mots de passe en clair (localStorage). Ne pas utiliser en production.

document.addEventListener("DOMContentLoaded", () => {
    const header = document.querySelector(".header");
    const sidebar = document.querySelector(".sidebar");
    const main = document.querySelector(".main");
    const logoutBtn = document.getElementById("logoutBtn");

    const LS_USERS = 'stages_users_v1';
    const LS_TASKS = 'stages_tasks_v1';
    const LS_current = 'stages_currentUserId_v1';

    const LS_CURRENT = LS_current; // keep variable name used below

    // seed initial data si vide
    initStorage();

    // load
    let users = load(LS_USERS);
    let tasks = load(LS_TASKS);
    let currentUserId = localStorage.getItem(LS_CURRENT);

    // si utilisateur connecté -> app, sinon -> login screen
    if (currentUserId) {
        renderHeaderLogin();
        renderSidebar();
        renderMainContent();
        if (logoutBtn) logoutBtn.style.display = 'inline-block';
    } else {
        renderLoginScreen();
        if (logoutBtn) logoutBtn.style.display = 'none';
    }

    // logout handler
    if (logoutBtn) {
        logoutBtn.addEventListener("click", () => {
            logout();
        });
    }

    // Delegation d'événements au document (menu, boutons dynamiques)
    document.addEventListener("click", (e) => {
        // bouton notifications (header)
        if (e.target.closest && e.target.closest('#notifBtn')) {
            const cur = getCurrentUser();
            if (!cur) return alert("Connecte-toi pour voir les notifications.");
            users = load(LS_USERS);
            const u = users.find(x => String(x.id) === String(cur.id));
            const notes = (u && u.notifications) ? u.notifications : [];
            if (!notes || notes.length === 0) {
                alert("Aucune notification.");
            } else {
                const lines = notes.map(n => {
                    const date = new Date(n.ts);
                    return `${date.toLocaleString()} — ${n.text}`;
                }).join("\n\n");
                alert(lines);
                u.notifications = notes.map(n => ({ ...n, read: true }));
                save(LS_USERS, users);
                renderHeaderLogin();
            }
            return;
        }

        // navigation menu (sidebar)
        const menuItem = e.target.closest(".menu__item");
        if (menuItem && sidebar) {
            const items = sidebar.querySelectorAll(".menu__item");
            items.forEach(i => i.classList.remove("active"));
            menuItem.classList.add("active");
            renderMainContent(menuItem.textContent.trim());
            return;
        }

        // actions sur les tâches (view / mark / delete)
        const actionBtn = e.target.closest("[data-action]");
        if (actionBtn) {
            const action = actionBtn.dataset.action;
            const article = actionBtn.closest(".task-card");
            const tid = article && article.dataset.id;

            if (action === "view") {
                const t = tasks.find(x => String(x.id) === String(tid));
                if (t) showTaskModal(t);
                return;
            }
            if (action === "mark") {
                const mode = actionBtn.dataset.mode || 'next';
                changeTaskStatus(tid, mode);
                return;
            }
            if (action === "delete") {
                const cur = getCurrentUser();
                const t = tasks.find(x => String(x.id) === String(tid));
                if (!t) return alert("Tâche introuvable");
                if (cur && (cur.role === "superadmin" || String(t.createdBy) === String(cur.id))) {
                    if (!confirm("Supprimer cette tâche ?")) return;
                    tasks = tasks.filter(x => String(x.id) !== String(tid));
                    save(LS_TASKS, tasks);
                    renderMainContent("Tâches");
                } else {
                    alert("Accès refusé");
                }
                return;
            }

            // delete user action (dans admin users)
            if (action === "delete-user") {
                const uid = actionBtn.dataset.id;
                if (!confirm("Supprimer cet utilisateur ?")) return;
                users = users.filter(x => String(x.id) !== String(uid));
                tasks = tasks.filter(t => String(t.createdBy) !== String(uid) && String(t.assignedTo) !== String(uid));
                save(LS_USERS, users);
                save(LS_TASKS, tasks);
                renderMainContent("Utilisateurs");
                renderHeaderLogin();
                return;
            }
        }

        // ---------- LOGIN via login screen (maintenant : saisie du nom) ----------
        if (e.target && e.target.id === "loginBtn") {
            const nameInput = document.getElementById("loginName");
            const uidName = nameInput ? nameInput.value.trim() : "";
            const pwdInput = document.getElementById("loginPassword");
            const pwd = pwdInput ? pwdInput.value : "";

            if (!uidName) return alert("Donne ton nom pour te connecter");

            users = load(LS_USERS);
            const user = users.find(u => String(u.name).toLowerCase() === String(uidName).toLowerCase());
            if (!user) return alert("Utilisateur introuvable — crée un compte si nécessaire");

            if ((user.password && user.password === pwd) || (!user.password && pwd === "")) {
                loginAs(user.id);
            } else {
                alert("Mot de passe incorrect");
            }
            return;
        }

        // ---------- CREATE ACCOUNT via login screen ----------
        if (e.target && e.target.id === "createAccountBtn") {
            const name = document.getElementById("newAccountName").value.trim();
            const role = document.getElementById("newAccountRole").value;
            const pwd = document.getElementById("newAccountPassword").value;
            const pwd2 = document.getElementById("newAccountPasswordConfirm").value;

            if (!name) return alert("Donne un nom");
            if (!pwd || pwd.length < 6) return alert("Mot de passe requis (minimum 6 caractères)");
            if (pwd !== pwd2) return alert("Les mots de passe ne correspondent pas");

            users = load(LS_USERS);
            const exists = users.some(u => String(u.name).toLowerCase() === String(name).toLowerCase());
            if (exists) return alert("Un utilisateur avec ce nom existe déjà. Choisis un autre nom ou connecte-toi.");

            const u = { id: genId(), name, role, password: pwd };
            if (role === "stagiaire") u.mentorId = null;
            u.notifications = [];

            users.push(u);
            save(LS_USERS, users);
            showMessage("Compte créé — tu peux te connecter maintenant");
            renderLoginScreen();
            return;
        }

        // autres actions gérées ailleurs
    });

    /* ---------- FUNCTIONS ---------- */

    function initStorage() {
        if (!localStorage.getItem(LS_USERS)) {
            const seedUsers = [
                { id: genId(), name: "Admin", role: "superadmin", password: "admin123", notifications: [] },
                { id: genId(), name: "Encadrant1", role: "encadrant", password: "enc123", notifications: [] },
                { id: genId(), name: "Stagiaire1", role: "stagiaire", password: "stag123", mentorId: null, notifications: [] }
            ];
            save(LS_USERS, seedUsers);
            users = seedUsers;
        }
        if (!localStorage.getItem(LS_TASKS)) {
            save(LS_TASKS, []);
            tasks = [];
        }
    }

    function getUnreadCount(uid) {
        if (!uid) return 0;
        const us = load(LS_USERS);
        const u = us.find(x => String(x.id) === String(uid));
        if (!u || !u.notifications) return 0;
        return u.notifications.filter(n => !n.read).length;
    }

    // ===== RENDERS =====

    function renderLoginScreen() {
        const existing = header.querySelector(".header-login");
        if (existing) existing.remove();
        if (logoutBtn) logoutBtn.style.display = "none";

        main.innerHTML = `
      <div class="auth-container">
        <div class="auth-box login-box">
          <h2>Se connecter</h2>

          <label>Nom d'utilisateur</label>
          <input id="loginName" type="text" placeholder="Tape ton nom complet">

          <label>Mot de passe</label>
          <input id="loginPassword" type="password" placeholder="Mot de passe">

          <button id="loginBtn" class="btn">Connexion</button>
        </div>

        <div class="auth-box signup-box">
          <h2>Créer un compte</h2>
          <label>Nom complet</label>
          <input id="newAccountName" type="text" placeholder="ex: Sami">

          <label>Rôle</label>
          <select id="newAccountRole">
            <option value="stagiaire">Stagiaire</option>
            <option value="encadrant">Encadrant</option>
          </select>

          <label>Mot de passe</label>
          <input id="newAccountPassword" type="password" placeholder="Mot de passe (min 6 caractères)">

          <label>Confirmer mot de passe</label>
          <input id="newAccountPasswordConfirm" type="password" placeholder="Confirmer le mot de passe">

          <button id="createAccountBtn" class="btn">S’inscrire</button>
        </div>
      </div>
    `;

        if (sidebar) sidebar.innerHTML = "";
    }

    function renderHeaderLogin() {
        const old = header.querySelector(".header-login");
        if (old) old.remove();

        const div = document.createElement("div");
        div.className = "header-login";

        const span = document.createElement("span");
        span.textContent = "Utilisateur :";
        span.style.color = "#fff";

        const select = document.createElement("select");
        select.id = "userSwitch";
        select.style.padding = "6px";
        select.style.borderRadius = "6px";

        select.appendChild(new Option("(changer d'utilisateur)", ""));
        users = load(LS_USERS);
        users.forEach(u => {
            const o = new Option(`${u.name} (${u.role})`, u.id);
            if (String(u.id) === String(currentUserId)) o.selected = true;
            select.appendChild(o);
        });

        select.addEventListener("change", () => {
            const id = select.value;
            if (!id) return;
            const pwd = prompt("Entrez le mot de passe pour cet utilisateur (annuler pour annuler) :");
            if (pwd === null) {
                select.value = "";
                return;
            }

            users = load(LS_USERS);
            const user = users.find(u => String(u.id) === String(id));
            if (!user) {
                alert("Utilisateur introuvable");
                select.value = "";
                return;
            }

            if ((user.password && user.password === pwd) || (!user.password && pwd === "")) {
                loginAs(id);
            } else {
                alert("Mot de passe incorrect");
                select.value = "";
            }
        });

        div.appendChild(span);
        div.appendChild(select);

        const notifBtn = document.createElement("button");
        notifBtn.id = "notifBtn";
        notifBtn.className = "btn btn--ghost";
        notifBtn.style.marginLeft = "8px";
        const unread = getUnreadCount(currentUserId);
        notifBtn.textContent = "🔔" + (unread > 0 ? ` (${unread})` : "");
        div.appendChild(notifBtn);

        const right = header.querySelector(".header__right");
        if (right) right.prepend(div);
        if (logoutBtn) logoutBtn.style.display = 'inline-block';
    }

    function renderSidebar() {
        if (!sidebar) return;
        sidebar.innerHTML = '';
        users = load(LS_USERS);
        tasks = load(LS_TASKS);

        const role = getCurrentRole();
        let items = ["Tableau de bord", "Tâches", "Profil"];
        if (role === "superadmin") items = ["Tableau de bord", "Utilisateurs", "Affectations", "Tâches", "Profil"];
        else if (role === "encadrant") items = ["Tableau de bord", "Tâches", "Mes stagiaires", "Profil"];
        else if (role === "stagiaire") items = ["Tableau de bord", "Tâches", "Profil"];

        const ul = document.createElement("ul");
        ul.className = "menu";
        items.forEach((it, i) => {
            const li = document.createElement("li");
            li.className = "menu__item";
            if (i === 0) li.classList.add("active");
            li.textContent = it;
            ul.appendChild(li);
        });
        sidebar.appendChild(ul);
    }

    function renderMainContent(forceSection) {
        const sel = forceSection || sidebar.querySelector(".menu__item.active")?.textContent?.trim() || "Tableau de bord";
        main.innerHTML = '';
        if (!getCurrentUser()) {
            renderLoginScreen();
            return;
        }
        if (sel === "Tableau de bord") renderDashboard();
        else if (sel === "Tâches") renderTasksView(getCurrentRole());
        else if (sel === "Utilisateurs") {
            if (getCurrentRole() !== "superadmin") return showMessage("Accès refusé");
            renderUsersAdmin();
        } else if (sel === "Affectations") {
            if (getCurrentRole() !== "superadmin") return showMessage("Accès refusé");
            renderAffectations();
        } else if (sel === "Profil") renderProfile();
        else if (sel === "Mes stagiaires") {
            if (getCurrentRole() !== "encadrant") return showMessage("Accès refusé");
            renderEncadrantAssignments();
        }

        else main.innerHTML = '<section class="panel"><p>Section inconnue</p></section>';
    }

    function renderDashboard() {
        users = load(LS_USERS);
        tasks = load(LS_TASKS);
        const cur = getCurrentUser();

        let taskInfo = "";
        if (cur.role === "superadmin") {
            taskInfo = `<p>Tâches : <strong>${tasks.length}</strong></p>`;
        } else if (cur.role === "stagiaire") {
            const myTasks = tasks.filter(t => String(t.assignedTo) === String(cur.id));
            taskInfo = `<p>Mes tâches : <strong>${myTasks.length}</strong></p>`;
        }
        // ⚡ encadrant => taskInfo reste vide, donc rien ne s'affiche

        const panel = document.createElement("section");
        panel.className = "panel";
        panel.innerHTML = `
    <h2 class="panel__title">Tableau de bord</h2>
    <p>Bienvenue, <strong>${escapeHtml(cur.name)}</strong></p>
    <p>Utilisateurs : <strong>${users.length}</strong></p>
    ${taskInfo}
  `;
        main.appendChild(panel);
    }


    function renderTasksView(role) {
        users = load(LS_USERS); tasks = load(LS_TASKS);
        const panel = document.createElement("section");
        panel.className = "panel";
        panel.innerHTML = `<h2 class="panel__title">Tâches</h2>`;

        if (!getCurrentUser()) {
            panel.innerHTML += '<p>Connecte-toi pour accéder aux tâches.</p>';
            main.appendChild(panel); return;
        }

        if (role === "encadrant") {
            const form = document.createElement("div");
            form.className = "card";
            form.style.padding = "12px";
            form.style.marginBottom = "12px";

            form.innerHTML = `
        <h3>Créer une tâche</h3>

        <div class="form-row">
          <label for="newTaskTitle">Titre</label>
          <input id="newTaskTitle" type="text" />
        </div>

        <div class="form-row">
          <label for="newTaskDesc">Description</label>
          <textarea id="newTaskDesc" rows="3"></textarea>
        </div>

        <div class="form-row">
          <label for="assignToSelect">Assigner à (stagiaire)</label>
          <select id="assignToSelect"></select>
        </div>

        <div style="margin-top:8px; display:flex; justify-content:flex-end;">
          <button id="createTaskBtn" class="btn">Créer</button>
        </div>
      `;
            panel.appendChild(form);

            const select = form.querySelector("#assignToSelect");
            users.filter(u => u.role === "stagiaire").forEach(s => {
                const opt = document.createElement("option");
                opt.value = s.id;
                opt.textContent = s.name;
                select.appendChild(opt);
            });

            form.querySelector("#createTaskBtn").addEventListener("click", () => {
                const title = document.getElementById("newTaskTitle").value.trim();
                const desc = document.getElementById("newTaskDesc").value.trim();
                const assignedTo = document.getElementById("assignToSelect").value;
                if (!title || !assignedTo) return alert("Titre et stagiaire requis");
                const t = { id: genId(), title, desc, assignedTo, createdBy: getCurrentUser().id, status: 'todo', history: [{ ts: Date.now(), action: 'created', by: getCurrentUser().id }] };
                tasks.push(t); save(LS_TASKS, tasks);
                renderMainContent("Tâches");
            });
        }

        let visible = [];
        if (role === "superadmin") visible = tasks.slice();
        else if (role === "encadrant") visible = tasks.filter(t => String(t.createdBy) === String(getCurrentUser().id));
        else if (role === "stagiaire") visible = tasks.filter(t => String(t.assignedTo) === String(getCurrentUser().id));

        const listContainer = document.createElement("div");
        listContainer.className = "task-grid";
        listContainer.style.marginTop = "12px";

        const cur = getCurrentUser(); // <-- important: get current user once and pass to rendering
        if (visible.length > 0) {
            listContainer.innerHTML = visible.map(t => taskCardHtml(t, cur)).join("");
        } else {
            listContainer.innerHTML = "";
        }

        panel.appendChild(listContainer);
        main.appendChild(panel);
    }

    function renderUsersAdmin() {
        users = load(LS_USERS); tasks = load(LS_TASKS);
        const panel = document.createElement("section");
        panel.className = "panel";
        panel.innerHTML = `<h2 class="panel__title">Gestion des utilisateurs</h2>`;

        const form = document.createElement("div");
        form.className = "card"; form.style.padding = "12px"; form.style.marginBottom = "12px";
        form.innerHTML = `
      <h3>Créer un utilisateur</h3>
      <label>Nom<br><input id="newUserName" type="text"></label>
      <label>Rôle<br>
        <select id="newUserRole">
          <option value="stagiaire">Stagiaire</option>
          <option value="encadrant">Encadrant</option>
        </select>
      </label>
      <label>Mot de passe<br><input id="newUserPassword" type="password" placeholder="min 6 caractères"></label>
      <label>Confirmer mot de passe<br><input id="newUserPasswordConfirm" type="password"></label>
      <div style="margin-top:8px; display:flex; justify-content:flex-end;">
        <button id="createUserBtn" class="btn">Créer</button>
      </div>
    `;
        panel.appendChild(form);

        const list = document.createElement("div");
        list.innerHTML = `<h3>Utilisateurs</h3>
      <table style="width:100%; border-collapse:collapse">
        <thead><tr><th>Nom</th><th>Rôle</th><th>Affecté à</th><th>Actions</th></tr></thead>
        <tbody id="usersTbody"></tbody>
      </table>`;
        panel.appendChild(list);
        main.appendChild(panel);

        function renderUsersTable() {
            const tbody = document.getElementById("usersTbody");
            tbody.innerHTML = "";
            users.forEach(u => {
                const tr = document.createElement("tr");
                tr.innerHTML = `
          <td style="padding:6px; border-bottom:1px solid #eee">${escapeHtml(u.name)}</td>
          <td style="padding:6px; border-bottom:1px solid #eee">${u.role}</td>
          <td style="padding:6px; border-bottom:1px solid #eee">${u.role === 'stagiaire' ? (userById(u.mentorId)?.name || '-') : '-'}</td>
          <td style="padding:6px; border-bottom:1px solid #eee">
            <button class="btn" data-action="delete-user" data-id="${u.id}">Supprimer</button>
          </td>`;
                tbody.appendChild(tr);
            });
        }

        document.getElementById("createUserBtn").addEventListener("click", () => {
            const name = document.getElementById("newUserName").value.trim();
            const role = document.getElementById("newUserRole").value;
            const pwd = document.getElementById("newUserPassword").value;
            const pwd2 = document.getElementById("newUserPasswordConfirm").value;

            if (!name) return alert("Donner un nom");
            if (!pwd || pwd.length < 6) return alert("Mot de passe requis (minimum 6 caractères)");
            if (pwd !== pwd2) return alert("Les mots de passe ne correspondent pas");

            const u = { id: genId(), name, role, password: pwd };
            if (role === "stagiaire") u.mentorId = null;
            u.notifications = [];

            users = load(LS_USERS);
            users.push(u); save(LS_USERS, users);
            renderUsersTable();
            renderHeaderLogin();
            showMessage("Utilisateur créé avec mot de passe");
        });

        renderUsersTable();
    }

    function renderAffectations() {
        users = load(LS_USERS);
        const panel = document.createElement("section");
        panel.className = "panel";
        panel.innerHTML = `<h2 class="panel__title">Affectations</h2>`;

        const form = document.createElement("div");
        form.className = "card"; form.style.padding = "12px"; form.style.marginBottom = "12px";
        form.innerHTML = `
      <label>Stagiaire<br><select id="assignStagSelect"></select></label>
      <label>Encadrant<br><select id="assignEncSelect"></select></label>
      <div style="margin-top:8px; display:flex; justify-content:flex-end;"><button id="assignBtn" class="btn">Affecter</button></div>
    `;
        panel.appendChild(form);

        const stagSelect = form.querySelector("#assignStagSelect");
        const encSelect = form.querySelector("#assignEncSelect");
        users.filter(u => u.role === "stagiaire").forEach(s => { const o = document.createElement("option"); o.value = s.id; o.textContent = s.name; stagSelect.appendChild(o); });
        users.filter(u => u.role === "encadrant").forEach(e => { const o = document.createElement("option"); o.value = e.id; o.textContent = e.name; encSelect.appendChild(o); });

        form.querySelector("#assignBtn").addEventListener("click", () => {
            const sid = stagSelect.value; const eid = encSelect.value;
            if (!sid || !eid) return alert("Choisir stagiaire et encadrant");
            const st = users.find(u => String(u.id) === String(sid));
            st.mentorId = eid; save(LS_USERS, users);
            showMessage(`${st.name} affecté(e) à ${userById(eid).name}`);
            renderMainContent("Affectations");
        });

        main.appendChild(panel);
    }

    function renderEncadrantAssignments() {
        users = load(LS_USERS);
        const cur = getCurrentUser();
        if (!cur || cur.role !== "encadrant") return;

        const panel = document.createElement("section");
        panel.className = "panel";
        panel.innerHTML = `<h2 class="panel__title">Mes stagiaires</h2>`;

        // --- Formulaire d’attache d’un stagiaire à l’encadrant courant ---
        const form = document.createElement("div");
        form.className = "card";
        form.style.padding = "12px";
        form.style.marginBottom = "12px";
        form.innerHTML = `
    <label>Choisir un stagiaire<br>
      <select id="encadrantStagSelect"></select>
    </label>
    <div style="margin-top:8px; display:flex; justify-content:flex-end;">
      <button id="linkStagiaireBtn" class="btn">Ajouter à ma liste</button>
    </div>
  `;
        panel.appendChild(form);

        // Remplir la liste des stagiaires
        const stagSelect = form.querySelector("#encadrantStagSelect");
        users
            .filter(u => u.role === "stagiaire")
            .forEach(s => {
                const o = document.createElement("option");
                o.value = s.id;
                const encName = s.mentorId ? (userById(s.mentorId)?.name || "Non affecté") : "Non affecté";
                o.textContent = `${s.name} — Encadrant: ${encName}`;
                stagSelect.appendChild(o);
            });

        // Bouton "Ajouter à ma liste" => assigne mentorId = encadrant courant
        form.querySelector("#linkStagiaireBtn").addEventListener("click", () => {
            const sid = stagSelect.value;
            if (!sid) return alert("Choisir un stagiaire");

            users = load(LS_USERS);
            const st = users.find(u => String(u.id) === String(sid));
            if (!st) return alert("Stagiaire introuvable");

            // Optionnel : demander confirmation si déjà affecté à un autre encadrant
            if (st.mentorId && String(st.mentorId) !== String(cur.id)) {
                const ok = confirm(`${st.name} est déjà affecté(e) à ${userById(st.mentorId)?.name || "un encadrant"}. Voulez-vous réaffecter ce stagiaire à vous ?`);
                if (!ok) return;
            }

            st.mentorId = cur.id;
            save(LS_USERS, users);
            showMessage(`${st.name} est maintenant affecté(e) à vous`);
            renderMainContent("Mes stagiaires"); // re-render pour rafraîchir la liste
        });

        // --- Liste des stagiaires déjà rattachés à cet encadrant ---
        const mine = users.filter(u => u.role === "stagiaire" && String(u.mentorId) === String(cur.id));
        const list = document.createElement("div");
        list.innerHTML = "<h3>Stagiaires que vous encadrez</h3>";
        if (mine.length > 0) {
            const ul = document.createElement("ul");
            ul.style.marginTop = "6px";
            mine.forEach(s => {
                const li = document.createElement("li");
                li.textContent = s.name;
                ul.appendChild(li);
            });
            list.appendChild(ul);
        } else {
            list.innerHTML += "<p>Aucun stagiaire affecté pour le moment.</p>";
        }
        panel.appendChild(list);

        main.appendChild(panel);
    }



    function renderProfile() {
        const cur = getCurrentUser();
        const panel = document.createElement("section");
        panel.className = "panel";
        if (!cur) { panel.innerHTML = `<h2 class="panel__title">Profil</h2><p>Connecte-toi pour voir ton profil.</p>`; main.appendChild(panel); return; }
        panel.innerHTML = `<h2 class="panel__title">Mon profil</h2>
      <p>Nom: <strong>${escapeHtml(cur.name)}</strong></p>
      <p>Rôle: <strong>${cur.role}</strong></p>
      ${cur.role === 'stagiaire' ? `<p>Encadrant: <strong>${userById(cur.mentorId)?.name || 'Non affecté'}</strong></p>` : ''}`;
        main.appendChild(panel);
    }

    // ===== actions =====

    function loginAs(id) {
        currentUserId = id;
        localStorage.setItem(LS_CURRENT, id);
        users = load(LS_USERS); tasks = load(LS_TASKS);
        renderHeaderLogin(); renderSidebar(); renderMainContent();
        if (logoutBtn) logoutBtn.style.display = 'inline-block';
        showMessage(`Connecté(e) : ${userById(id).name} (${userById(id).role})`);
    }

    function logout() {
        localStorage.removeItem(LS_CURRENT);
        currentUserId = null;
        const hl = header.querySelector(".header-login");
        if (hl) hl.remove();
        if (logoutBtn) logoutBtn.style.display = 'none';
        renderLoginScreen();
        showMessage("Déconnecté");
    }

    function getCurrentUser() {
        if (!currentUserId) return null;
        return userById(currentUserId);
    }
    function getCurrentRole() { const u = getCurrentUser(); return u ? u.role : null; }
    function userById(id) { if (!id) return null; users = load(LS_USERS); return users.find(u => String(u.id) === String(id)) || null; }

    function showTaskModal(task) {
        const creator = userById(task.createdBy);
        const creatorName = creator ? creator.name : 'Inconnu';
        let encadrantAffiche = null;
        if (creator && creator.role === 'encadrant') {
            encadrantAffiche = creatorName;
        } else {
            const assignee = userById(task.assignedTo);
            encadrantAffiche = assignee && assignee.mentorId ? (userById(assignee.mentorId)?.name || 'Non affecté') : 'Non affecté';
        }

        const assignee = userById(task.assignedTo);
        const assigneeName = assignee?.name || 'Inconnu';
        alert(`Tâche: ${task.title}\nAssignée à: ${assigneeName}\nEncadrant: ${encadrantAffiche}\nCréée par: ${creatorName}\n\n${task.desc}\n\nStatut: ${task.status}`);
    }

    function changeTaskStatus(taskId, mode = 'next') {
        tasks = load(LS_TASKS);
        const t = tasks.find(x => String(x.id) === String(taskId));
        if (!t) return;
        const states = ['todo', 'inprogress', 'done'];
        if (mode === 'done') {
            t.status = 'done';
        } else {
            let idx = states.indexOf(t.status); if (idx === -1) idx = 0;
            idx = Math.min(states.length - 1, idx + 1);
            t.status = states[idx];
        }
        t.history = t.history || []; t.history.push({ ts: Date.now(), action: 'status:' + t.status, by: currentUserId });
        save(LS_TASKS, tasks);

        // notification pour l'encadrant si c'est le stagiaire qui marque done
        if (mode === 'done' && currentUserId && String(currentUserId) === String(t.assignedTo)) {
            const creator = userById(t.createdBy);
            let encadrantId = null;
            if (creator && creator.role === 'encadrant') {
                encadrantId = creator.id;
            } else {
                const assignee = userById(t.assignedTo);
                if (assignee && assignee.mentorId) encadrantId = assignee.mentorId;
            }

            if (encadrantId) {
                users = load(LS_USERS);
                const enc = users.find(u => String(u.id) === String(encadrantId));
                const actor = userById(currentUserId);
                if (enc) {
                    enc.notifications = enc.notifications || [];
                    enc.notifications.push({
                        id: genId(),
                        text: `${actor ? actor.name : 'Un stagiaire'} a marqué la tâche "${t.title}" comme faite.`,
                        ts: Date.now(),
                        taskId: t.id,
                        from: currentUserId,
                        read: false
                    });
                    save(LS_USERS, users);
                }
            }
        }

        renderMainContent("Tâches");
    }

    // IMPORTANT: taskCardHtml now accepts the current user as a second parameter (falling back to getCurrentUser())
    function taskCardHtml(t, curParam) {
        const cur = curParam || getCurrentUser();
        const badgeLabel = t.status === 'todo' ? 'À faire' : t.status === 'inprogress' ? 'En cours' : 'Terminé';
        const markDisabled = t.status === 'done' ? 'disabled' : '';

        const assignee = userById(t.assignedTo);
        const creator = userById(t.createdBy);
        let mentorName = null;
        if (creator && creator.role === 'encadrant') {
            mentorName = creator.name;
        } else if (assignee && assignee.mentorId) {
            mentorName = userById(assignee.mentorId)?.name || null;
        }

        if (cur && cur.role === 'stagiaire' && String(cur.id) === String(t.assignedTo)) {
            const btnLabel = t.status === 'done' ? 'Terminé' : 'Fait';
            const disabledAttr = t.status === 'done' ? 'disabled' : '';
            return `
        <article class="task-card" data-id="${t.id}">
          <div class="task-card__head">
            <h3 class="task-card__title">${escapeHtml(t.title)}</h3>
            <span class="badge status--${t.status}">${badgeLabel}</span>
          </div>
          <p>Assignée à : <strong>${escapeHtml(assignee?.name || '—')}</strong></p>
          ${mentorName ? `<p>Encadrant : <strong>${escapeHtml(mentorName)}</strong></p>` : ''}
          <p style="color:#444; margin:6px 0;">${escapeHtml(t.desc)}</p>
          <div style="display:flex; gap:8px;">
            <button data-action="view" class="btn">Voir</button>
            <button data-action="mark" data-mode="done" class="btn btn--ghost" ${disabledAttr}>${btnLabel}</button>
          </div>
        </article>
      `;
        }

        return `
      <article class="task-card" data-id="${t.id}">
        <div class="task-card__head">
          <h3 class="task-card__title">${escapeHtml(t.title)}</h3>
          <span class="badge status--${t.status}">${badgeLabel}</span>
        </div>
        <p>Assignée à : <strong>${escapeHtml(assignee?.name || '—')}</strong></p>
        ${mentorName ? `<p>Encadrant : <strong>${escapeHtml(mentorName)}</strong></p>` : ''}
        <p style="color:#444; margin:6px 0;">${escapeHtml(t.desc)}</p>
        <div style="display:flex; gap:8px;">
          <button data-action="view" class="btn">Voir</button>
          <button data-action="mark" class="btn btn--ghost" ${markDisabled}>Marquer suivant</button>
          <button data-action="delete" class="btn" style="background:#e53e3e; color:#fff;">Supprimer</button>
        </div>
      </article>
    `;
    }

    function showMessage(text) {
        console.log(text);
        const old = document.querySelector(".app-msg"); if (old) old.remove();
        const div = document.createElement("div"); div.className = "app-msg"; div.textContent = text; document.body.appendChild(div);
        setTimeout(() => div.remove(), 2200);
    }

    /* storage utils */
    function save(key, data) { localStorage.setItem(key, JSON.stringify(data)); }
    function load(key) { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : []; } catch (e) { return []; } }

    /* petits helpers */
    function genId() { return Math.random().toString(36).slice(2, 9); }
    function escapeHtml(str) { return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;'); }

}); // DOMContentLoaded
