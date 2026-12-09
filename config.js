/*
  SERWER PRZEKAŹNIKOWY (TURN) – pomaga, gdy telefony na danych komórkowych nie mogą się połączyć.

  Dane pochodzą z panelu Metered (TURN Server → Credentials → "RTCConfiguration snippet").
  Żeby wyłączyć przekaźnik, ustaw:  iceServers: []
*/
window.TURN_CONFIG = {
  iceServers: [
    { urls: "stun:stun.relay.metered.ca:80" },
    { urls: "turn:europe.relay.metered.ca:80",                username: "6a4f7726086052cbc57333b4", credential: "v3p2RxZskPMCpHvI" },
    { urls: "turn:europe.relay.metered.ca:80?transport=tcp",  username: "6a4f7726086052cbc57333b4", credential: "v3p2RxZskPMCpHvI" },
    { urls: "turn:europe.relay.metered.ca:443",               username: "6a4f7726086052cbc57333b4", credential: "v3p2RxZskPMCpHvI" },
    { urls: "turns:europe.relay.metered.ca:443?transport=tcp", username: "6a4f7726086052cbc57333b4", credential: "v3p2RxZskPMCpHvI" },
  ],
};
