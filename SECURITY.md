# Sicurezza e Privacy (Linee Guida)

Questa applicazione implementa principi di **privacy by design** e **least privilege**.

## Requisiti minimi
- Ambienti separati: dev / staging / produzione.
- Accesso ai dati di produzione limitato al minimo necessario.
- Log di audit per azioni sensibili.
- Cifratura in transito (HTTPS) e a riposo (DB/backup).

## Ruoli
- `admin`: gestione utenti, reset password, consultazione audit log.
- `user`: accesso ai propri dati.

## Best practice operative
- Nessun accesso diretto al DB di produzione per sviluppatori non autorizzati.
- Rotazione credenziali e gestione sicura dei secret.
- Backup con retention definita e controlli di accesso.

## Note
Aggiornare questa pagina con policy aziendali e riferimenti legali (es. GDPR).
