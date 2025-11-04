import WebSocketserver from 'ws';

// --- Configuração das Sessões de Teste ---
const SESSIONS_CONFIG = [
    { 
        id: 'session1', 
        kick: 'canalA', // Mude para canais reais se quiser ver mensagens
        twitch: 'canalA'
    },
    { 
        id: 'session2', 
        kick: 'canalB', 
        twitch: 'canalB'
    },
    { 
        id: 'session3', 
        kick: 'canalC', 
        twitch: 'canalC'
    }
];

// --- Função para conectar e configurar a sessão ---
function startSessionClient({ id, kick, twitch }) {
    const WS_URL = `ws://localhost:8080/?session=${id}`;
    const ws = new WebSocketserver(WS_URL);

    console.log(`[CLIENTE ${id}] Tentando conectar em: ${WS_URL}`);

    ws.on('open', () => {
        console.log(`[CLIENTE ${id}] Conectado. Enviando configuração...`);
        
        // Configura o Kick para esta sessão
        if (kick) {
            ws.send(JSON.stringify({ type: 'SET_KICK_CHANNEL', channel: kick }));
            console.log(`[CLIENTE ${id}] -> SET_KICK_CHANNEL: ${kick}`);
        }
        
        // Configura o Twitch para esta sessão
        if (twitch) {
            ws.send(JSON.stringify({ type: 'SET_CHANNEL', channel: twitch }));
            console.log(`[CLIENTE ${id}] -> SET_CHANNEL: ${twitch}`);
        }
    });

    ws.on('message', e => {
        const data = JSON.parse(e.toString());
        
        // Filtra a mensagem de CONFIG_UPDATE para não poluir o log
        if (data.type === 'CONFIG_UPDATE') {
            return;
        }

        // Log de Debug Chave: Exibe o ID da sessão que recebeu a mensagem
        console.log(`[<-- ${id} | RECEBIDO] Usuário: ${data.user} | Conteúdo: ${data.content}`);
    });

    ws.on('close', () => {
        console.log(`[CLIENTE ${id}] Conexão WS fechada.`);
    });
    
    ws.on('error', err => {
        console.error(`[CLIENTE ${id}] Erro WS: ${err.message}`);
    });
}

// --- Inicia os três clientes ---
SESSIONS_CONFIG.forEach(config => startSessionClient(config));

// Mantém o processo Node.js vivo por tempo suficiente para testar
console.log('\nClientes iniciados. O processo ficará ativo por 60 segundos para receber mensagens.\n');
setTimeout(() => {
    console.log('\nTeste finalizado.');
    process.exit(0);
}, 60000);