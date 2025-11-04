import React, { useEffect, useState, useRef } from 'react';
import axios from 'axios';


const KickImg = 'https://cdn.corard.tv/kick/kick.png';
const TwitchImg = 'https://cdn-icons-png.flaticon.com/512/4926/4926630.png';

function parseKickEmotes(content) {
  const emoteRegex = /\[emote:(\d+):?([a-zA-Z0-9_-]+)?\]/g;
  const KICK_EMOTE_BASE_URL = "https://files.kick.com/emotes/";
  return content.replace(emoteRegex, (m, id, name) =>
    `<img src="${KICK_EMOTE_BASE_URL}${id}/fullsize" alt="${name || 'emote'}" class="emote" style="height:1em; vertical-align:middle;" />`);
}

// Função para buscar o ID do chatroom da Kick usando Axios
async function fetchKickChatroomId(username) {
  const KICK_API_URL = `https://kick.com/api/v2/channels/${username}`;

  try {
    const response = await axios.get(KICK_API_URL, {
      headers: {
        'Accept': 'application/json',
        'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7'
      }
    });

    return response.data?.chatroom?.id || null;

  } catch (error) {
    if (error.response) {
      console.error(`[Kick API - AXIOS] Erro HTTP ${error.response.status} ao buscar ${username}.`);
    } else {
      console.error(`[Kick API - AXIOS] Erro de rede: ${error.message}`);
    }
    return null;
  }
}

export default function ChatOverlay() {
  const [messages, setMessages] = useState([]);
  // null = esperando busca; ID numérico = sucesso; false = falha ou não é necessário
  const [kickIdRoom, setKickIdRoom] = useState(null);
  const wsRef = useRef(null);

  const params = new URLSearchParams(window.location.search);
  const kickParam = params.get('kick');
  const twitchParam = params.get('twitch');
  const session = params.get('session') || 'default';


  // 1. EFEITO: Busca o ID do chatroom da Kick
  useEffect(() => {
    if (kickParam) {
      // Inicia a busca assíncrona
      fetchKickChatroomId(kickParam).then(id => {
        // Define o estado com o ID ou 'false' se falhou/não encontrado
        setKickIdRoom(id || false);
      });
    } else {
      // Se kickParam não está na URL, define como false para liberar a conexão WS
      setKickIdRoom(false);
    }
  }, [kickParam]);


  // 2. EFEITO: Gerencia a conexão WebSocket (Depende do kickIdRoom ser resolvido)
  useEffect(() => {

    // 🛑 Bloqueia a execução se ainda estiver esperando o resultado da busca (kickIdRoom é null)
    if (kickIdRoom === null) {
      return;
    }

    const WS_URL = `ws://localhost:8080/?session=${session}`;
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      // ✅ Envia o ID numérico da Kick APENAS se kickIdRoom for um valor positivo (ID numérico)
      if (kickIdRoom) {
        // Servidor deve esperar por SET_KICK_ID com o chatroomId
        console.log(kickIdRoom)
        ws.send(JSON.stringify({ type: 'SET_KICK_ID', chatroomId: kickIdRoom }));
      }
      if (twitchParam) {
        ws.send(JSON.stringify({ type: 'SET_CHANNEL', channel: twitchParam }));
      }
    };

    ws.onmessage = e => {
      const data = JSON.parse(e.data);
      if (data.type === 'CONFIG_UPDATE') {
        // Atualiza a configuração se o servidor mandar os dados da sessão
        if (data.kickChatroomId && !kickParam) ws.send(JSON.stringify({ type: 'SET_KICK_ID', chatroomId: data.kickChatroomId }));
        if (data.twitchChannel && !twitchParam) ws.send(JSON.stringify({ type: 'SET_CHANNEL', channel: data.twitchChannel }));
        return;
      }
      setMessages(prev => [...prev, data]);
    };

    ws.onclose = () => console.log('[Overlay] WS fechado');
    ws.onerror = err => console.error('[Overlay] WS erro', err);

    // Limpeza: Fecha o WebSocket quando o componente desmonta ou as dependências mudam
    return () => ws.close();

    // Dependências: Roda novamente quando kickIdRoom muda (de null para ID/false), twitchParam, ou session
  }, [kickIdRoom, twitchParam, session]);


  const renderContent = msg => ({ __html: msg.platform === 'kick' ? parseKickEmotes(msg.content) : msg.content });

  return (
    <div className="overlay-wrapper">
      <div className="chat-container">
        {messages.slice(-10).map((msg, i) => (
          // Novo wrapper para a animação e posicionamento do pop
          <div key={i} className="chat-message-wrapper">

            {/* O POP REDONDO */}
            <div className="platform-icon-bubble">
              {msg.platform === 'twitch' ?
                <img src={TwitchImg} alt="Twitch" /> :
                <img src={KickImg} alt="Kick" />
              }
            </div>

            {/* O BLOCO BRANCO DA MENSAGEM */}
            <div className="chat-message">
              {/* NOME DO USUÁRIO EM PRETO */}
              <strong className="user-name">
                {msg.user}:
              </strong>

              {/* CONTEÚDO DA MENSAGEM EM PRETO */}
              <span className="message-content" dangerouslySetInnerHTML={renderContent(msg)} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}