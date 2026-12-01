# TrustReview

**Des avis clients infalsifiables** : un client ne peut noter un commerce que s'il y a **réellement payé** via un smart contract Ethereum, un avis **ne peut jamais être supprimé** (ni par le commerçant, ni par l'administrateur, ni par nous), et toute modération est **collective (2 modérateurs sur 3) et publique**.

> Projet Blockchain IGL4 — 2026 · Ayoub Ben Jeddou, Ahmed Ben Salem, Ala Eddine Karchoud.
> Prototype local : réseau Hardhat, **ETH de test uniquement**, aucune donnée personnelle réelle, aucune clé privée publiée.

- Conception détaillée et diagrammes : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Script de démonstration (5 min) : [docs/DEMO.md](docs/DEMO.md)
- Guide de soutenance (qui explique quoi, questions du jury) : [docs/GUIDE-SOUTENANCE.md](docs/GUIDE-SOUTENANCE.md)
- **Maîtriser le projet** (où est chaque chose dans le code, cycle de vie d'un avis, où se fait le hash, gas mesuré, 50 questions/réponses) : [docs/MAITRISER-LE-PROJET.md](docs/MAITRISER-LE-PROJET.md)
- **Présentation animée** (10 diapos interactives, vue présentateur avec la touche N) : [docs/presentation.html](docs/presentation.html), ou en ligne : https://claude.ai/artifact/Uymhuxa1BxL1aEzR8Qg4XP
- Support de soutenance (même contenu sans animations, exportable en PDF/PPTX pour Classroom) : https://claude.ai/artifact/TDdz9N2ieSH355rJoWZV2w
- Discours complet de la soutenance, par orateur (doc éditable) : https://claude.ai/artifact/BXqM7HDAcWFZsopzcoh3kM
- **Animation commentée** (architecture, blocs, hash, connexion, achat, avis, indexeur, refus, modération + laboratoire Keccak-256) : [docs/explication-animee.html](docs/explication-animee.html) à ouvrir dans un navigateur, ou en ligne : https://claude.ai/artifact/W61xrHS6Eiv73mZetTxLvG

---

## 1. Pourquoi une blockchain ?

Sur une plateforme d'avis classique, c'est l'opérateur qui décide quels avis existent : un `DELETE` en base suffit à faire disparaître une critique, et rien n'empêche un faux avis. Ici, les règles sont exécutées par le contrat `TrustReview` :

| Règle | Où elle est garantie |
|-------|----------------------|
| Pas d'avis sans achat | `writeReview` exige que `msg.sender` soit l'acheteur d'un paiement enregistré |
| Un seul avis par achat, note de 1 à 5, 500 octets max | vérifications dans `writeReview` |
| Le commerçant ne peut pas s'auto-noter | `buy` refuse `msg.sender == propriétaire` (`SelfPurchase`) |
| Un avis ne disparaît jamais | **aucune fonction de suppression**, pas de proxy |
| Modification unique sous 7 jours, original conservé | `editReview` |
| Modération : masquer ≠ supprimer, quorum 2/3, réversible | `voteHide` / `voteRestore`, modérateurs fixés au déploiement |
| Moyenne non manipulable | calculée par le contrat (`averageRating`) |
| Un remboursement ne retire pas le droit d'avis | `refund` ne touche pas aux avis |

Le reste (descriptions, logos, signalements, recherche, statistiques, notifications) vit dans un backend classique, qui n'est qu'une **copie indexée** de la chaîne.

## 2. Architecture

```
React (Vite) ──REST──► Express/TS ──Prisma──► PostgreSQL
     │                   └─ indexeur d'événements (seul écrivain des données on-chain en base)
     ├── MetaMask ──transactions signées par l'utilisateur──► TrustReview.sol (Hardhat)
     └── lecture directe du contrat (page « Vérifier un avis »), sans passer par le backend
```

- Le **serveur ne possède aucune clé** : il ne peut ni payer, ni écrire, ni modérer.
- Connexion **par signature du wallet** (message à usage unique, style EIP-4361) : ni mot de passe, ni email.
- La base est **reconstructible** à tout moment depuis les événements du contrat (`npm run indexer:rebuild`).

## 3. Technologies

| Couche | Outils |
|--------|--------|
| Contrat | Solidity 0.8.28, Hardhat 2.30, OpenZeppelin 5.6 (`Ownable2Step`, `ReentrancyGuard`) |
| Backend | Node.js 22+ (testé avec 24), Express 5, TypeScript 5.9, Prisma 6.19, PostgreSQL 16 (Docker), Zod, ethers 6, JWT (cookie httpOnly), Multer |
| Frontend | React 19, Vite 6, Tailwind CSS 4, React Router 7, TanStack Query 5, ethers 6, Lucide, qrcode |
| Tests | Hardhat (Mocha/Chai), Vitest + Supertest contre un vrai nœud Hardhat |

## 4. Prérequis

- Node.js ≥ 22 et npm
- Docker Desktop (PostgreSQL)
- MetaMask (extension navigateur)

## 5. Installation

```bash
npm run install:all     # dépendances des 3 dossiers
npm run setup           # backend/.env (secret de session), PostgreSQL Docker (port 5434), schéma Prisma
```

`backend/.env` contient un secret local généré : il ne doit jamais être commité (il est dans `.gitignore`).

## 6. Lancement (4 terminaux)

```bash
npm run chain           # 1. nœud Hardhat local (http://127.0.0.1:8545, chainId 31337)
npm run demo:reset      # 2. déploie le contrat + données de démo (vraies transactions des comptes de test)
npm run dev:api         # 3. API http://localhost:4100/api/v1 (+ indexeur)
npm run dev:web         # 4. interface http://localhost:5174
```

`npm run demo:reset` peut être relancé à tout moment : l'API détecte le nouveau contrat et réindexe toute seule. Si le nœud Hardhat est redémarré, la chaîne repart de zéro : relancer `npm run demo:reset`.

## 7. Configurer MetaMask

1. Ajouter le réseau *Hardhat Local* : RPC `http://127.0.0.1:8545`, chain ID `31337`, symbole `ETH` (le site propose aussi de l'ajouter).
2. Importer les comptes de test : copier leurs clés **depuis la sortie de `npm run chain`** (comptes publics de test Hardhat, sans valeur ; ne jamais les utiliser sur un vrai réseau). Ce dépôt ne contient aucune clé.
3. Après chaque `npm run chain`, effacer l'historique du compte dans MetaMask (*Paramètres* › loupe › « *Clear activity tab data* » ; selon la version, dans *Avancé* ou *Developer tools*) pour éviter les erreurs de nonce.

## 8. Comptes de démonstration (comptes Hardhat)

| Compte | Rôle | Données créées par `demo:reset` |
|--------|------|---------------------------------|
| #0 | Administrateur (`owner`) | valide Café Yasmine et Librairie El Kitab |
| #1, #2, #3 | Modérateurs (fixés au déploiement) | #1 et #2 ont masqué l'avis n° 4 (numéro de téléphone) |
| #4 | Commerçant « Café Yasmine » (Tunis) | 3 produits, a répondu à l'avis n° 1, a remboursé l'achat n° 5 |
| #5 | Commerçant « Librairie El Kitab » (Sfax) | 2 produits |
| #6 | Client « Amine » | avis 5★ (café) et 4★ (librairie) |
| #7 | Client « Sarra » | avis 3★ (café), avis masqué (librairie), achat remboursé non noté |
| #8 | Client « Nour » | **aucun achat** : sert à la démo en direct |
| #9 | « Pâtisserie Les Délices » (Sousse) | demande **en attente** : l'admin la valide en direct |

## 9. Tests

```bash
npm test                # contrat + backend
npm run test:contract   # 39 tests Hardhat
npm run test:backend    # 30 tests Vitest (nœud Hardhat dédié sur :8546, base trustreview_test)
npm run demo:refus      # plan B : rejoue 10 tentatives interdites contre le contrat déployé
npm --prefix blockchain run gas:report   # gas consommé par chaque fonction
```

- **Contrat** : chaque règle (succès + refus nommé), délais (avance du temps : 90 j, 7 j, 30 j), quorum de modération, conflits d'intérêts, réversibilité, remboursement sans perte du droit d'avis, absence de fonction de suppression, destinataire qui refuse l'ETH, tentative de réentrance, invariant « solde du contrat = soldes à retirer + commission ».
- **Backend** : connexion par signature (nonce rejoué, expiré, mauvais signataire), cookie httpOnly, CSRF, rôles lus sur la chaîne, indexation idempotente, droits d'avis (délai, cooldown), signalements, file de modération en direct, détection d'une base falsifiée + reconstruction, `POST /transactions` (transaction d'autrui, autre contrat), logo vérifié par ses octets.

## 10. Structure

```
blockchain/   contrat TrustReview.sol, tests, scripts (deploy, seed, demo-refus)
backend/      API Express (routes → services), Prisma, indexeur, tests
frontend/     application React (pages, composants, accès MetaMask et lecture directe du contrat)
docs/         ARCHITECTURE.md, DEMO.md, GUIDE-SOUTENANCE.md
scripts/      reset-demo.mjs
```

## 11. Limites connues

- **Achats fictifs** (attaque Sybil) : un commerçant peut payer depuis d'autres wallets pour se noter. La commission de 2 %, le cooldown de 30 jours et l'affichage du montant le rendent coûteux et visible, sans l'empêcher totalement.
- La blockchain prouve **qui** a écrit et **qu'il a payé**, pas que l'avis est **vrai**.
- Le texte est **public et définitif** (choix assumé) : l'interface avertit avant l'envoi ; la modération peut masquer, jamais effacer.
- Les **modérateurs** (2 sur 3) et l'**administrateur** (validation des commerces) sont des hypothèses de confiance, limitées et publiques.
- Le backend reste centralisé (recherche, logos, signalements) ; si notre serveur mentait, la page « Vérifier un avis » le détecterait.
- Coût en gas du texte on-chain ; en production : réseau de couche 2. Réseau local de démonstration, pas de vrais paiements.
