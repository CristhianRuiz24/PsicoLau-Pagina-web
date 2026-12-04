#!/usr/bin/env node
/**
 * quickCheck.js — Verificador fail-fast de sintaxis y calidad para hooks de Antigravity
 * 
 * Contrato PostToolUse de Antigravity:
 * - Recibe payload JSON por stdin
 * - Emite `{}` por stdout al finalizar exitosamente
 * - Si detecta un error de sintaxis en el archivo modificado, emite alerta a stderr
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { escanearTextoPorSecretos, esArchivoAuditable } = require('../checkSecretsGuard');

const ROOT_DIR = path.resolve(__dirname, '../../');

function leerStdin() {
  try {
    if (process.stdin.isTTY) {
      return '';
    }
    return fs.readFileSync(0, 'utf-8');
  } catch {
    return '';
  }
}

function ejecutarQuickCheck() {
  const inputRaw = leerStdin();
  let targetFile = null;

  if (inputRaw && inputRaw.trim()) {
    try {
      const data = JSON.parse(inputRaw);
      if (data?.toolCall?.args?.TargetFile) {
        targetFile = data.toolCall.args.TargetFile;
      } else if (data?.toolCall?.args?.Path) {
        targetFile = data.toolCall.args.Path;
      }
    } catch {
      // Ignorar errores de parsing de stdin
    }
  }

  // 1. Si el archivo modificado es un script JS, verificar sintaxis específica
  if (targetFile && targetFile.endsWith('.js') && fs.existsSync(targetFile)) {
    try {
      execSync(`node --check "${targetFile}"`, { stdio: 'pipe' });
    } catch (err) {
      process.stderr.write(`\n❌ [HOOK ERROR] Error sintáctico detectado en ${path.relative(ROOT_DIR, targetFile)}:\n${err.message}\n`);
    }
  }

  // 2. Si se modificó algo en panel/js/, ejecutar verificación rápida de los módulos ESM
  if (!targetFile || targetFile.includes('panel/js/')) {
    try {
      execSync(`node "${path.join(ROOT_DIR, 'scripts/testFrontendSyntax.js')}"`, { stdio: 'pipe' });
    } catch (err) {
      process.stderr.write(`\n❌ [HOOK ERROR] Falla en verificación sintáctica ESM del frontend:\n${err.message}\n`);
    }
  }

  // 3. Guardia de secretos fail-fast sobre el archivo modificado (cuando existe, es auditable y no es .env)
  if (targetFile && fs.existsSync(targetFile) && fs.statSync(targetFile).isFile() && esArchivoAuditable(targetFile)) {
    try {
      const contenido = fs.readFileSync(targetFile, 'utf-8');
      const fugas = escanearTextoPorSecretos(contenido);
      if (fugas.length > 0) {
        const detalle = fugas.map(f => `[${f.tipo}] ${f.match.slice(0, 10)}...`).join(', ');
        process.stderr.write(
          `\n❌ [HOOK SECURITY] Posible secreto detectado en ${path.relative(ROOT_DIR, targetFile)}: ${detalle}\n`
        );
      }
    } catch (err) {
      process.stderr.write(`\n⚠️ [HOOK WARNING] No se pudo escanear secretos en ${targetFile}: ${err.message}\n`);
    }
  }

  // Contrato PostToolUse: siempre emitir JSON {} en stdout
  process.stdout.write('{}\n');
}

ejecutarQuickCheck();
