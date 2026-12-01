# Script de démonstration (5 minutes)

La plateforme se présente comme en production : aucune page n'est prévue pour la démo.

- **Scénarios réussis** : achat, avis vérifié, réponse du commerçant, retrait des gains, modération à 2 sur 3, validation d'un commerce.
- **Scénarios refusés**, démontrés en direct de deux façons :
  - **par l'interface**, en utilisant le site comme le ferait un fraudeur (changer de wallet dans MetaMask, profiter d'un onglet resté ouvert). Le site ne bloque rien : c'est **le contrat** qui refuse ;
  - **en contournant le site**, comme un attaquant qui appelle le contrat depuis un terminal. Le contrat refuse quand même : les règles ne dépendent pas de notre interface.

Pour chaque scénario, ce document donne :
- les **étapes** ;
- **À dire** : le texte du présentateur, à reformuler avec vos mots ;
- **À souligner** : ce qu'il faut montrer du doigt à l'écran, et l'idée que le jury doit retenir ;
- **Si le jury demande** : la question qui risque de venir juste après, avec sa réponse.

**Règle d'or :** chaque fois que quelque chose se passe à l'écran, dites **qui** a décidé. Ce n'est jamais « le site » ni « notre serveur » : c'est **le contrat**.

---

## Avant la soutenance (10 minutes avant)

Lancez ces 4 commandes dans le dossier `C:\Users\Ayoub\Documents\IGL4\Sem1\Blockchain\Projet\TrustReview` :

```bash
npm run chain           # terminal 1 (laisser ouvert)
npm run demo:reset      # terminal 2 (s'arrête seul ; le garder pour les commandes de la démo)
npm run dev:api         # terminal 3 (laisser ouvert)
npm run dev:web         # terminal 4 (laisser ouvert)
```

Ensuite :

- **MetaMask** (un seul navigateur) : réseau *Hardhat Local* (31337), comptes #0 (Admin), #1 (Modérateur 1), #2 (Modérateur 2), #4 (Café Yasmine), #7 (Sarra) et #8 (Nour) importés. Effacez les données d'activité de chaque compte (MetaMask › Paramètres › loupe : « Clear activity tab data » ; selon la version, dans Avancé ou Developer tools).
- **Navigateur** : http://localhost:5174, connecté avec **#8 Nour**.
- **Terminal 5**, ouvert dans `TrustReview\blockchain` : préparez la console « attaquant » (refus n° 4) avant de commencer.
- **Plan B** si MetaMask pose problème : `npm run demo:refus` (10 refus du contrat), `npm run blocs`, `npm test`.

---

## Déroulé (5 minutes)

| Temps | Qui | Scénario |
|-------|-----|----------|
| 0:00 | Ala Eddine | Ouverture : la page **Café Yasmine** |
| 0:15 | Ala Eddine | **Réussi n° 1** : Nour achète un café crème |
| 0:40 | Ala Eddine | **Réussi n° 2** : Nour publie un avis vérifié (préparer avant le 2ᵉ onglet du refus n° 1) |
| 1:10 | Ala Eddine | **Refus n° 1** : double avis par un onglet resté ouvert (`AlreadyReviewed`) |
| 1:35 | Ayoub | **Refus n° 2** : un autre wallet note l'achat de Nour (`NotBuyer`) |
| 2:05 | Ayoub | **Refus n° 3** : le commerçant achète chez lui (`SelfPurchase`) |
| 2:25 | Ayoub | **Refus n° 4** : l'attaquant contourne le site (console) |
| 3:05 | Ayoub | **Réussi n° 3** : le commerçant répond à l'avis |
| 3:25 | Ahmed | **Réussi n° 5** : la modération à 2 sur 3 (avis n° 4 déjà masqué, ou en direct si le temps le permet) |
| 3:50 | Ahmed | **Falsification** : la base modifiée est détectée, puis reconstruite |
| 4:35 | Ahmed | **Réussi n° 6** : l'admin valide la pâtisserie, puis conclusion |

Si le temps manque, sautez dans cet ordre : réussi n° 6, refus n° 3, réussi n° 3. **Ne sautez jamais** les réussis n° 1 et 2, un refus et la falsification : c'est ce que le cahier des charges et le jury attendent.

---

## Ouverture (0:00, Ala Eddine)

Page **Commerces** → **Café Yasmine**.

**À dire :**
> « Voici TrustReview tel qu'un client le voit. Ce qui change par rapport à Google ou TripAdvisor : la note moyenne n'est pas calculée par notre serveur, mais par le smart contract. Et chaque avis porte ce badge, *Achat vérifié*, avec le montant réellement payé. On va vous montrer pourquoi on ne peut pas tricher. »

**À souligner :**
- la phrase « **Moyenne calculée par le smart contract** » sous la note ;
- le badge vert **« Achat vérifié · 0,004 ETH »** sur un avis ;
- l'avis n° 4 **masqué** (on y reviendra) : il n'a pas disparu de la liste.

---

## Les scénarios réussis

Les scénarios 1 et 2 forment le **scénario principal** demandé par le cahier des charges.

### Réussi n° 1 : un client achète (`buy`)

1. Connecté avec **#8 Nour**, page **Café Yasmine** → **Acheter** « Café crème » (0,004 ETH).
2. MetaMask affiche la transaction : 0,004 ETH **vers le contrat**. **Confirmer**.

**À dire :**
> « Nour achète un café crème. Regardez MetaMask : l'argent ne part pas chez le commerçant, il part vers le contrat. Nour signe avec sa clé privée, qui ne quitte jamais son wallet. Le contrat vérifie le produit, le commerce, que Nour n'est pas le commerçant et que le montant est exact. Puis il crédite 98 % au commerçant et 2 % à la plateforme. Cet achat devient la preuve qui donne à Nour le droit de laisser un avis pendant 90 jours. »

**À souligner :**
- dans MetaMask, le **destinataire = l'adresse du contrat**, pas celle du commerçant ;
- le suivi « En attente de votre signature → Envoyée → **Confirmée sur la blockchain** » et le **hash de la transaction** ;
- le bandeau vert « **Achat n° X enregistré** » ;
- **idée clé** : le paiement **est** la preuve d'achat. Sans paiement via le contrat, pas d'avis possible.

**Si le jury demande** « où se fait le hash affiché ? » : « MetaMask signe la transaction ; son hash est le Keccak-256 de la transaction signée, recalculé par le nœud. Notre code ne le calcule pas, il le reçoit et s'en sert comme identifiant. »

### Réussi n° 2 : le client publie un avis vérifié (`writeReview`)

1. **Laisser un avis** dans le bandeau vert. **Tapez d'abord un numéro de téléphone** dans le commentaire : l'alerte apparaît.
2. Retirez le numéro, choisissez 4★, écrivez un commentaire propre, **Publier sur la blockchain** → signer.

**À dire :**
> « Avant même d'envoyer, le site prévient : le texte sera public et définitif, alors il ne faut pas y mettre de données personnelles. Nour publie son avis. Le contrat fait sept vérifications : l'achat existe, c'est bien l'acheteur qui signe, l'achat n'a pas déjà d'avis, il date de moins de 90 jours, la note est entre 1 et 5, le texte fait moins de 500 octets, et pas d'autre avis de ce wallet sur ce commerce depuis 30 jours. Le texte est stocké en entier dans le contrat. À partir de maintenant, personne ne peut le supprimer, ni Nour, ni le commerçant, ni nous. »

**À souligner :**
- l'**alerte « données personnelles »** : on a pensé au RGPD ;
- « **signé par le wallet 0x2361…1e8f** » dans le formulaire : c'est Nour ;
- l'avis apparaît **en haut**, avec « Achat vérifié » ; la **moyenne** et la **répartition des notes** changent tout de suite ;
- cliquez « **Vérifier sur la blockchain** » → « identique à celui du contrat » ;
- **idée clé** : l'avis est **lié à un paiement** et **impossible à supprimer**.

**Si le jury demande** « pourquoi stocker le texte en clair et pas un hash ? » : « Avec un hash, notre serveur pourrait cacher le texte : on prouverait seulement qu'il a existé. En clair dans le contrat, il ne peut pas disparaître. Le prix : plus de gas, et un texte public pour toujours, d'où l'alerte. »

### Réussi n° 3 : le commerçant répond (`replyToReview`)

1. MetaMask → **#4 Café Yasmine**, puis **Se connecter avec 0x15d3…** → **Espace commerçant** → onglet *Avis sans réponse*.
2. Écrivez une réponse → **Répondre** → signer.

**À dire :**
> « Côté commerçant, voici tout ce qu'il peut faire avec un avis : répondre, une seule fois. Sa réponse est publique et définitive, comme l'avis. Cherchez un bouton supprimer ou modifier : il n'existe pas, parce que la fonction n'existe pas dans le contrat. »

**À souligner :**
- l'**absence** de tout bouton supprimer ou modifier dans l'espace commerçant ;
- la réponse sous l'avis, sur la page publique ; Nour notifiée (cloche) ;
- **idée clé** : un droit de réponse équilibré, sans pouvoir de censure.

### Réussi n° 4 : le commerçant retire ses gains (`withdraw`) (facultatif)

1. **Espace commerçant** → « Gains disponibles dans le contrat » → **Retirer vers mon wallet** → signer.

**À dire :**
> « Les ventes n'ont pas été envoyées au commerçant, elles ont été créditées dans le contrat. C'est lui qui retire son argent. Le contrat met son solde à zéro avant d'envoyer : c'est la protection contre la réentrance, vue au chapitre 4. »

**À souligner :**
- le solde MetaMask qui augmente, les gains qui tombent à 0 ;
- **idée clé** : *pull payment*. Un destinataire malveillant ne peut bloquer que lui-même.

### Réussi n° 5 : la modération à 2 sur 3 (`voteHide`)

**Version courte (sans attente) :** MetaMask → **#1 Modérateur**, se connecter → **Modération** → section *Contenus masqués* : l'avis n° 4.

**Version en direct (si le temps le permet) :**
1. Avec n'importe quel compte, **Signaler** un avis (raison « Hors sujet »).
2. **#1 Modérateur 1** → **Modération** → **Voter pour masquer** : l'avis reste **visible**, « 1/2 vote ».
3. **#2 Modérateur 2** → **Voter pour masquer** → l'avis est masqué.

**À dire :**
> « Un avis abusif, ici un numéro de téléphone, n'est jamais supprimé. Il faut que deux modérateurs sur trois votent pour le masquer, avec une raison publique. Un seul modérateur ne peut rien faire : c'est le même principe que le quorum du PBFT au chapitre 5. Ces trois modérateurs sont fixés dans le contrat au déploiement : l'administrateur ne peut pas en nommer de plus complaisants. Et la décision est réversible : deux votes contraires le rétablissent. »

**À souligner :**
- après le 1er vote : « **1/2 vote** », l'avis est **toujours visible** ;
- la **raison publique** affichée, l'onglet *Décisions publiques* avec les deux votants ;
- la **moyenne recalculée** sans l'avis masqué ;
- **idée clé** : masquer ≠ supprimer. On le prouve à l'étape suivante.

**Puis, tout de suite :** **Vérifier un avis** → n° 4 → « afficher le texte conservé dans le contrat ».

> « Le site ne diffuse plus ce texte, mais il est toujours dans le contrat : votre navigateur vient de le lire directement, sans passer par notre serveur. »

### Réussi n° 6 : l'administrateur valide un commerce (`approveShop`)

1. MetaMask → **#0 Admin**, se connecter → **Administration** → *Demandes* → **Valider** « Pâtisserie Les Délices ».
2. *Plateforme et audit* → **Lancer l'audit** → « Base de données conforme à la blockchain ».

**À dire :**
> « Le seul vrai pouvoir de l'administrateur : valider les commerces, pour éviter les faux commerces et les usurpations d'enseigne. Regardez son espace : rien ne lui permet de toucher à un avis. Même l'administrateur de la plateforme est limité par le contrat. »

**À souligner :**
- la pâtisserie passe à **Actif** et apparaît dans **Commerces** ;
- l'**absence** de toute action sur les avis dans l'espace admin ;
- l'**audit conforme** : la base est identique à la blockchain.

---

## Les refus en direct

À dire **avant** le premier refus :
> « Maintenant, on va essayer de tricher. On ne passe par aucune page spéciale : on utilise le site comme le ferait un fraudeur, puis on attaque le contrat directement. »

### Refus n° 1 : double avis par un onglet resté ouvert (`AlreadyReviewed`)

1. **Avant de publier l'avis du réussi n° 2**, ouvrez un **2ᵉ onglet** sur **Mes achats** → **Laisser un avis** pour le café crème. Laissez la fenêtre ouverte.
2. Revenez au 1ᵉʳ onglet et publiez l'avis normalement.
3. Dans le 2ᵉ onglet, la fenêtre est toujours ouverte : 5★, « Deuxième avis », **Publier sur la blockchain**.
4. **Résultat** : « Refusée par le smart contract : **AlreadyReviewed**. Détecté lors de la simulation : rien n'a été envoyé à la blockchain ».

**À dire :**
> « Nour avait un deuxième onglet ouvert, et le site lui proposait encore d'écrire un avis. Le site ne l'a pas bloqué. C'est le contrat qui refuse, avec l'erreur AlreadyReviewed : un seul avis par achat. Et MetaMask a simulé la transaction avant de l'envoyer : rien n'est parti, rien n'a coûté. »

**À souligner :**
- le **nom de l'erreur**, qui vient **du contrat** ;
- « Détecté lors de la simulation : **rien n'a été envoyé** » ;
- **idée clé** : la sécurité ne dépend pas de l'interface.

### Refus n° 2 : un autre wallet note l'achat de Nour (`NotBuyer`)

1. Nour achète un **Cahier 200 pages** à la **Librairie El Kitab**, sans avis. (Pas chez Café Yasmine : Nour vient d'y noter, et la règle des 30 jours bloquerait un 2ᵉ avis dans ce commerce.)
2. **Connectez Sarra au site dans MetaMask**, sinon MetaMask continue de signer avec Nour :
   - MetaMask sur l'onglet `localhost:5174` → sélectionnez **#7 Sarra** → si « non connecté à ce site », **Connecter** ;
   - ou : icône de connexion du site › **Connecter d'autres comptes** › cochez Sarra.
3. **Vérifiez** que le bandeau orange affiche « MetaMask signera avec 0x14dc…9955 ». **Ne cliquez pas** sur « Se connecter avec… » : la session reste celle de Nour.
4. **Mes achats** → **Laisser un avis** sur le cahier : le formulaire indique « signé par le wallet **0x14dc…9955** ». 1★, « Faux avis », **Publier**.
5. **Résultat** : « Refusée par le smart contract : **NotBuyer** ».
6. Remettez MetaMask sur **#8 Nour**.

**À dire :**
> « Imaginons que Sarra a volé la session de Nour sur notre site, mais elle signe avec son propre wallet. Le site croit que c'est Nour. Le contrat, lui, ne connaît pas notre site : il ne connaît que l'adresse qui signe, msg.sender. Et cette adresse n'est pas celle de l'acheteur : NotBuyer. Pas d'avis sans achat, peu importe ce que dit notre serveur. »

**À souligner :**
- le **bandeau orange** : la session dit Nour, MetaMask signe avec Sarra ;
- « **signé par le wallet 0x14dc…** » dans le formulaire ;
- **idée clé** : l'identité, c'est **la signature**, pas la session du site (chapitre 2 : la signature prouve qui autorise l'opération).

### Refus n° 3 : le commerçant achète chez lui (`SelfPurchase`)

1. Session Nour, MetaMask sur **#4 Café Yasmine**, **connecté au site** (comme Sarra). Le bandeau indique « 0x15d3…6a65 ».
2. Page **Café Yasmine** → **Acheter**.
3. **Résultat** : « Refusée par le smart contract : **SelfPurchase** ».
4. Cliquez **Se connecter avec 0x15d3…** : vous êtes le commerçant pour la suite.

**À dire :**
> « Le moyen le plus simple de se faire de faux avis, c'est d'acheter chez soi. Le contrat l'interdit : SelfPurchase. Sans achat, pas d'avis : le commerçant ne peut donc jamais se noter avec son wallet. »

**À souligner :**
- **idée clé** : la règle est dans le contrat ;
- **à dire honnêtement si on vous le demande** : avec d'autres wallets, c'est possible (attaque Sybil, chapitre 5). Ça coûte 2 % à chaque fois, il faut attendre 30 jours entre deux avis, et le montant est affiché.

### Refus n° 4 : l'attaquant contourne le site (console Hardhat)

**Préparation, avant la soutenance (terminal 5) :**

```bash
cd C:\Users\Ayoub\Documents\IGL4\Sem1\Blockchain\Projet\TrustReview\blockchain
npx hardhat console --network localhost
```

Collez ces 4 lignes **une par une** :

```js
const { address } = JSON.parse((await import("node:fs")).readFileSync("../backend/src/chain/deployment.json", "utf8"))
const tr = await ethers.getContractAt("TrustReview", address)
const [admin, mod1, mod2, mod3, cafe, librairie, amine, sarra, nour] = await ethers.getSigners()
const essai = (appel) => appel.then(() => "ACCEPTÉ", (e) => "REFUSÉ par le contrat : " + (/custom error .(.*?)\(/.exec(e.message)?.[1] ?? e.message))
```

**Pendant la démo**, 3 ou 4 commandes suffisent :

```js
await essai(tr.connect(nour).writeReview.staticCall(1, 5, "Faux avis"))   // avis sans achat → NotBuyer
await essai(tr.connect(sarra).writeReview.staticCall(5, 6, "Six étoiles")) // note hors 1 à 5 → InvalidRating
await essai(tr.connect(cafe).editReview.staticCall(1, 5, "Avis réécrit"))  // modifier l'avis d'un autre → NotAuthor
await essai(tr.connect(nour).voteHide.staticCall(1, 0, 1))                // masquer sans être modérateur → NotModerator
await essai(tr.connect(nour).approveShop.staticCall(3))                   // valider sans être admin → OwnableUnauthorizedAccount
tr.interface.fragments.filter(f => f.type === "function" && f.stateMutability !== "view").map(f => f.name)
```

**À dire :**
> « Vous pourriez penser qu'on a simplement caché les boutons dans le site. Alors oublions le site. Ici, j'appelle le contrat directement, comme le ferait un pirate. Nour tente d'écrire un avis sans achat : NotBuyer. Une note de 6 étoiles, que le formulaire n'aurait jamais permise : InvalidRating. Le commerçant tente de réécrire l'avis d'un client : NotAuthor. Un simple utilisateur tente de masquer un avis : NotModerator. Les règles sont dans le contrat, pas dans notre interface. Et voici la liste de toutes les fonctions qui modifient le contrat : aucune ne supprime un avis. »

**À souligner :**
- chaque ligne affiche « **REFUSÉ par le contrat : …** » ;
- **6 étoiles** : impossible dans le site, et quand même refusé par le contrat ;
- la liste des fonctions : **pas de `delete`** ;
- **idée clé** : contourner l'interface ne sert à rien.

**Si le jury demande « c'est une simulation, pas une vraie transaction ? » :** utilisez le compte #5, qui ne sert pas dans MetaMask.

```js
const tx = await tr.connect(librairie).writeReview(1, 5, "Faux avis")
const recu = await ethers.provider.getTransactionReceipt(tx.hash)
recu.status        // 0 → minée, mais refusée par le contrat
recu.gasUsed       // ≈ 24 800 gas payés quand même
await tr.reviewCount()   // inchangé
```

> « Voilà une vraie transaction : elle est minée dans un bloc, avec le statut 0. Le contrat l'a annulée, aucun avis n'a été créé, mais le gas a été payé. C'est exactement ce que dit le chapitre 4. »

---

## Falsification de la base, puis réparation (Ahmed)

1. Dans le terminal 2 :

   ```bash
   docker exec trustreview-db psql -U trustreview -d trustreview -c "UPDATE \"Review\" SET rating = 1, comment = 'Café infect' WHERE id = 1;"
   ```

2. Rechargez la page **Café Yasmine** : l'avis n° 1 affiche maintenant 1★ « Café infect ».
3. **Vérifier un avis** → n° 1 → « **2 écarts** » (note et commentaire) en rouge.
4. Dans le terminal 2 : `npm run indexer:rebuild`.
5. Revérifiez l'avis n° 1 → « identique à celui du contrat ». La page du commerce affiche de nouveau 5★.

**À dire, étape 1-2 :**
> « Je joue maintenant un administrateur malhonnête qui a accès à notre base. Je transforme un avis 5 étoiles en 1 étoile, directement en SQL. Le site affiche le faux avis : sur une plateforme classique, personne ne le saurait. »

**À dire, étape 3 :**
> « Mais n'importe qui peut cliquer *Vérifier*. Le navigateur relit l'avis directement dans le contrat, sans passer par notre serveur, et compare : deux écarts. Le site ment, la blockchain fait foi. »

**À dire, étape 4-5 :**
> « La base n'est qu'une copie. Je la reconstruis en rejouant tous les événements du contrat depuis son déploiement. Tout redevient identique à la blockchain. »

**À souligner :**
- la colonne « **Blockchain (lu par votre navigateur)** » de la page Vérifier ;
- les **lignes rouges** des écarts ;
- **idée clé** : **la blockchain fait foi**. Notre serveur peut mentir ou tomber, les avis restent vérifiables.

---

## Conclusion (Ahmed, 15 secondes)

> « En résumé : on ne peut noter qu'après avoir payé, on ne peut pas supprimer un avis, même nous, et n'importe qui peut vérifier ce que le site affiche. Les limites, on les assume : un commerçant peut payer depuis d'autres wallets, ce qui lui coûte cher, et la blockchain prouve qui a écrit, pas que l'avis est vrai. Merci, nous sommes prêts pour vos questions. »

## Questions probables

Voir [GUIDE-SOUTENANCE.md](GUIDE-SOUTENANCE.md#4-questions-probables-du-jury) et [MAITRISER-LE-PROJET.md](MAITRISER-LE-PROJET.md#14-questions--réponses).
