#!/bin/sh
set -eu

CERT="/etc/letsencrypt/live/routea.psp.dozen.mephi.ru/fullchain.pem"
KEY="/etc/letsencrypt/live/routea.psp.dozen.mephi.ru/privkey.pem"

if [ -s "$CERT" ] && [ -s "$KEY" ]; then
    echo 'Routea Nginx: TLS certificate found; enabling HTTPS configuration.'
    cp /etc/nginx/routea-https.conf /etc/nginx/conf.d/default.conf
else
    echo 'Routea Nginx: certificate not found; HTTP bootstrap only. Do not use for login.'
    cp /etc/nginx/routea-http.conf /etc/nginx/conf.d/default.conf
fi
