#property strict
#property version   "1.00"
#property description "MT5 file bridge for Trading Floors; trading disabled by default"

#include <Trade/Trade.mqh>

input string SymbolsCsv = "BTCUSD,XAUUSD,EURUSD,US500";
input string BrokerSymbolsCsv = "BTCUSDm,XAUUSDm,EURUSDm,US500m";
input long ExpectedLogin = 0;
input string ExpectedServer = "";
input bool TradingEnabled = false;
input double MaxVolume = 0.14;
input int MaxOpenPositions = 4;
input int MaxOrdersPerHour = 12;
input int CommandMaxAgeSeconds = 15;
input int SnapshotPeriodMs = 500;

string CanonicalSymbols[];
string BrokerSymbols[];
bool HaveDemoAccount = false;
bool IsWriter = false;
string WriterLock = "";
string WriterHeartbeat = "";
CTrade Trade;
datetime OpenOrderTimes[];

string JsonString(const string value)
  {
   string out="\"";
   for(int i=0; i<StringLen(value); i++)
     {
      ushort ch=StringGetCharacter(value,i);
      if(ch==34) out+="\\\"";
      else if(ch==92) out+="\\\\";
      else if(ch==10) out+="\\n";
      else if(ch==13) out+="\\r";
      else if(ch==9) out+="\\t";
      else if(ch<32) out+=" ";
      else out+=StringSubstr(value,i,1);
     }
   return out+"\"";
  }

string TradeModeName()
  {
   long mode=AccountInfoInteger(ACCOUNT_TRADE_MODE);
   if(mode==ACCOUNT_TRADE_MODE_DEMO) return "DEMO";
   if(mode==ACCOUNT_TRADE_MODE_CONTEST) return "CONTEST";
   if(mode==ACCOUNT_TRADE_MODE_REAL) return "REAL";
   return "UNKNOWN";
  }

string MarginModeName()
  {
   long mode=AccountInfoInteger(ACCOUNT_MARGIN_MODE);
   if(mode==ACCOUNT_MARGIN_MODE_RETAIL_NETTING) return "NETTING";
   if(mode==ACCOUNT_MARGIN_MODE_RETAIL_HEDGING) return "HEDGING";
   if(mode==ACCOUNT_MARGIN_MODE_EXCHANGE) return "EXCHANGE";
   return "UNKNOWN";
  }

string UtcNow()
  {
   MqlDateTime t;
   TimeToStruct(TimeGMT(),t);
   return StringFormat("%04d-%02d-%02dT%02d:%02d:%02dZ",t.year,t.mon,t.day,t.hour,t.min,t.sec);
  }

string IsoUtc(const datetime serverTime)
  {
   datetime utcTime=serverTime+(TimeGMT()-TimeCurrent());
   MqlDateTime t;
   TimeToStruct(utcTime,t);
   return StringFormat("%04d-%02d-%02dT%02d:%02d:%02dZ",t.year,t.mon,t.day,t.hour,t.min,t.sec);
  }

bool StartsWith(const string value,const string prefix)
  {
   return StringLen(value)>=StringLen(prefix) && StringSubstr(value,0,StringLen(prefix))==prefix;
  }

int AliasCandidates(const string canonical,string &aliases[])
  {
   ArrayResize(aliases,0);
   if(canonical=="BTCUSD")
     {
      ArrayResize(aliases,1); aliases[0]="BTCUSD";
     }
   else if(canonical=="XAUUSD")
     {
      ArrayResize(aliases,2); aliases[0]="XAUUSD"; aliases[1]="GOLD";
     }
   else if(canonical=="EURUSD")
     {
      ArrayResize(aliases,1); aliases[0]="EURUSD";
     }
   else if(canonical=="US500")
     {
      ArrayResize(aliases,2); aliases[0]="US500"; aliases[1]="SP500";
     }
   else
     {
      ArrayResize(aliases,1); aliases[0]=canonical;
     }
   return ArraySize(aliases);
  }

string ResolveBrokerSymbol(const int index)
  {
   string name=BrokerSymbols[index];
   if(name!="" && SymbolSelect(name,true)) return name;
   return ""; // Exact broker names only; never guess a suffix or prefix.
  }

bool AcquireWriter()
  {
   if(WriterLock=="" || WriterHeartbeat=="") return false;
   if(!GlobalVariableCheck(WriterLock)) GlobalVariableTemp(WriterLock);
   if(!GlobalVariableCheck(WriterHeartbeat)) GlobalVariableTemp(WriterHeartbeat);
   double owner=GlobalVariableGet(WriterLock);
   if(owner==(double)ChartID()) { GlobalVariableSet(WriterHeartbeat,(double)TimeLocal()); return true; }
   if(owner==0.0 && GlobalVariableSetOnCondition(WriterLock,(double)ChartID(),0.0))
     { GlobalVariableSet(WriterHeartbeat,(double)TimeLocal()); return true; }
   double beat=GlobalVariableGet(WriterHeartbeat);
   if(owner!=0.0 && TimeLocal()-beat>65 && GlobalVariableSetOnCondition(WriterLock,(double)ChartID(),owner))
     { GlobalVariableSet(WriterHeartbeat,(double)TimeLocal()); return true; }
   return false;
  }

bool OwnsWriter()
  {
   return WriterLock!="" && GlobalVariableCheck(WriterLock) && GlobalVariableGet(WriterLock)==(double)ChartID();
  }

void ReleaseWriter()
  {
   if(WriterLock!="" && GlobalVariableCheck(WriterLock))
      if(GlobalVariableSetOnCondition(WriterLock,0.0,(double)ChartID()))
         GlobalVariableSet(WriterHeartbeat,0.0);
  }

string JsonValue(const string json,const string key)
  {
   string needle="\""+key+"\":";
   int at=StringFind(json,needle);
   if(at<0) return "";
   at+=StringLen(needle);
   while(at<StringLen(json) && (StringGetCharacter(json,at)==' ' || StringGetCharacter(json,at)==9)) at++;
   int end=at;
   if(end<StringLen(json) && StringGetCharacter(json,end)=='\"')
     {
      end++;
      while(end<StringLen(json))
        {
         ushort c=StringGetCharacter(json,end);
         if(c=='\\') { end+=2; continue; }
         if(c=='\"') break;
         end++;
        }
      if(end>=StringLen(json)) return "";
      return StringSubstr(json,at+1,end-at-1);
     }
   while(end<StringLen(json) && StringGetCharacter(json,end)!=',' && StringGetCharacter(json,end)!='}') end++;
   string value=StringSubstr(json,at,end-at);
   StringTrimLeft(value); StringTrimRight(value);
   return value;
  }

bool SafeClientId(const string id)
  {
   if(StringLen(id)<1 || StringLen(id)>64) return false;
   for(int i=0;i<StringLen(id);i++)
     {
      ushort c=StringGetCharacter(id,i);
      if(!((c>='A' && c<='Z') || (c>='a' && c<='z') || (c>='0' && c<='9') || c=='_' || c=='-')) return false;
     }
   return true;
  }

bool WriteJsonAtomic(const string tempName,const string finalName,const string json)
  {
   FileDelete(tempName);
   int h=FileOpen(tempName,FILE_WRITE|FILE_TXT|FILE_ANSI,0,CP_UTF8);
   if(h==INVALID_HANDLE) return false;
   bool ok=(FileWriteString(h,json+"\n")>0);
   FileFlush(h); FileClose(h);
   if(!ok) { FileDelete(tempName); return false; }
   return FileMove(tempName,0,finalName,FILE_REWRITE);
  }

void WriteAck(const string id,const string status,const string code,const ulong deal=0,const ulong order=0,
              const ulong position=0,const double price=0,const double volume=0,const double fee=0,
              const long magic=0,const datetime when=0)
  {
   string json="{\"clientOrderId\":"+JsonString(id)+",\"status\":"+JsonString(status);
   if(status=="REJECTED") json+=",\"code\":"+JsonString(code);
   if(status=="SENT")
     json+=",\"deal\":"+IntegerToString((long)deal)+",\"order\":"+IntegerToString((long)order)+
           ",\"position_id\":"+IntegerToString((long)position)+",\"price\":"+DoubleToString(price,8)+
           ",\"volume\":"+DoubleToString(volume,8)+",\"fee\":"+DoubleToString(fee,8)+
           ",\"magic\":"+IntegerToString(magic)+",\"time\":"+JsonString(IsoUtc(when));
   json+="}";
   WriteJsonAtomic("ack-"+id+".tmp","ack-"+id+".json",json);
  }

string ExactSymbol(const string canonical)
  {
   for(int i=0;i<ArraySize(CanonicalSymbols);i++)
      if(CanonicalSymbols[i]==canonical || BrokerSymbols[i]==canonical) return BrokerSymbols[i];
   return "";
  }

bool DemoIdentity()
  {
   return TerminalInfoInteger(TERMINAL_CONNECTED) && AccountInfoInteger(ACCOUNT_TRADE_MODE)==ACCOUNT_TRADE_MODE_DEMO &&
          (ExpectedLogin<=0 || AccountInfoInteger(ACCOUNT_LOGIN)==ExpectedLogin) &&
          (ExpectedServer=="" || AccountInfoString(ACCOUNT_SERVER)==ExpectedServer);
  }

void ProcessCommand(const string fileName)
  {
   if(!OwnsWriter()) return;
   int h=FileOpen(fileName,FILE_READ|FILE_TXT|FILE_ANSI,0,CP_UTF8);
   if(h==INVALID_HANDLE) return;
   if(FileSize(h)>16384) { FileClose(h); return; }
   string json=FileReadString(h); FileClose(h);
   string id=JsonValue(json,"clientOrderId");
   if(!SafeClientId(id) || fileName!="cmd-"+id+".json") return;
   string ledger="ledger-"+id+".json", ack="ack-"+id+".json";
   if(FileIsExist(ack)) return;
   if(FileIsExist(ledger)) { WriteAck(id,"UNKNOWN","LEDGER_IN_FLIGHT"); return; }
   // Durable local intent before broker forwarding. Existing ledger is never resent.
   if(!WriteJsonAtomic("ledger-"+id+".tmp",ledger,"{\"clientOrderId\":"+JsonString(id)+",\"status\":\"SENDING\"}")) return;
   string canonical=JsonValue(json,"symbol"), brokerSymbol=ExactSymbol(canonical);
   string side=JsonValue(json,"side"), reduce=JsonValue(json,"reduceOnly"), posText=JsonValue(json,"positionId");
   double volume=StringToDouble(JsonValue(json,"volume")), sl=StringToDouble(JsonValue(json,"stopLoss"));
   double tp=StringToDouble(JsonValue(json,"takeProfit"));
   long magic=(long)StringToInteger(JsonValue(json,"magic"));
   datetime expiry=(datetime)StringToInteger(JsonValue(json,"expiresAt"));
   bool closing=(reduce=="true");
   if(ExpectedLogin<=0 || ExpectedServer=="" || !DemoIdentity()) { WriteAck(id,"REJECTED","DEMO_GUARD"); return; }
   if(!TradingEnabled || !MQLInfoInteger(MQL_TRADE_ALLOWED) || !TerminalInfoInteger(TERMINAL_TRADE_ALLOWED))
     { WriteAck(id,"REJECTED","TRADING_DISABLED"); return; }
   if(brokerSymbol=="" || !SymbolSelect(brokerSymbol,true) || (side!="BUY" && side!="SELL") ||
      expiry<TimeGMT() || expiry>TimeGMT()+CommandMaxAgeSeconds || magic<=0)
     { WriteAck(id,"REJECTED","COMMAND_INVALID"); return; }
   if((closing && (posText=="" || posText=="null")) || (!closing && posText!="" && posText!="null"))
     { WriteAck(id,"REJECTED","REDUCE_ONLY_INVALID"); return; }
   if(!closing)
     {
      double minimum=SymbolInfoDouble(brokerSymbol,SYMBOL_VOLUME_MIN), step=SymbolInfoDouble(brokerSymbol,SYMBOL_VOLUME_STEP);
      if(volume<=0 || MathAbs(volume-minimum)>1e-8 || volume>MathMin(MaxVolume,SymbolInfoDouble(brokerSymbol,SYMBOL_VOLUME_MAX)) || step<=0 ||
         sl<=0 || (tp<0)) { WriteAck(id,"REJECTED","VOLUME_OR_SL_INVALID"); return; }
      if(PositionsTotal()>=MaxOpenPositions) { WriteAck(id,"REJECTED","POSITION_LIMIT"); return; }
      for(int p=0;p<PositionsTotal();p++)
        { ulong ticket=PositionGetTicket(p); if(ticket>0 && PositionGetString(POSITION_SYMBOL)==brokerSymbol) { WriteAck(id,"REJECTED","SYMBOL_POSITION_EXISTS"); return; } }
      datetime now=TimeCurrent();
      if(!HistorySelect(now-3600,now+60)) { WriteAck(id,"UNKNOWN","HISTORY_UNAVAILABLE"); return; }
      int hourly=0;
      for(int d=0;d<HistoryDealsTotal();d++)
        { ulong dt=HistoryDealGetTicket(d); if(dt>0 && HistoryDealGetInteger(dt,DEAL_TIME)>=now-3600 && HistoryDealGetInteger(dt,DEAL_ENTRY)==DEAL_ENTRY_IN) hourly++; }
      if(hourly>=MaxOrdersPerHour) { WriteAck(id,"REJECTED","HOURLY_LIMIT"); return; }
      MqlTick tick; if(!SymbolInfoTick(brokerSymbol,tick)) { WriteAck(id,"REJECTED","NO_QUOTE"); return; }
      double distance=SymbolInfoInteger(brokerSymbol,SYMBOL_TRADE_STOPS_LEVEL)*SymbolInfoDouble(brokerSymbol,SYMBOL_POINT);
      if((side=="BUY" && sl>tick.bid-distance) || (side=="SELL" && sl<tick.ask+distance))
        { WriteAck(id,"REJECTED","SL_SIDE_INVALID"); return; }
     }
   ulong positionTicket=(ulong)StringToInteger(posText);
   if(closing)
     {
      if(posText=="" || posText=="null" || positionTicket==0 || !PositionSelectByTicket(positionTicket) ||
         PositionGetString(POSITION_SYMBOL)!=brokerSymbol || MathAbs(PositionGetDouble(POSITION_VOLUME)-volume)>1e-8)
        { WriteAck(id,"REJECTED","POSITION_MISMATCH"); return; }
     }
   // Re-check identity at last point before forwarding, including ticket-bound closes.
   if(!OwnsWriter()) return;
   if(ExpectedLogin<=0 || ExpectedServer=="" || !DemoIdentity()) { WriteAck(id,"REJECTED","DEMO_GUARD"); return; }
   Trade.SetExpertMagicNumber((ulong)magic); Trade.SetDeviationInPoints(20); Trade.SetTypeFillingBySymbol(brokerSymbol);
   bool sent=closing ? Trade.PositionClose(positionTicket) :
             (side=="BUY" ? Trade.Buy(volume,brokerSymbol,0,sl,tp,"tf-"+id) : Trade.Sell(volume,brokerSymbol,0,sl,tp,"tf-"+id));
   uint ret=Trade.ResultRetcode();
   if(!sent && (ret==TRADE_RETCODE_TIMEOUT || ret==TRADE_RETCODE_CONNECTION || ret==TRADE_RETCODE_ERROR))
     { WriteAck(id,"UNKNOWN","SEND_UNCERTAIN"); return; }
   if(!sent || (ret!=TRADE_RETCODE_DONE && ret!=TRADE_RETCODE_DONE_PARTIAL && ret!=TRADE_RETCODE_PLACED))
     { WriteAck(id,"REJECTED","BROKER_REJECTED"); return; }
   ulong deal=Trade.ResultDeal(), order=Trade.ResultOrder();
   if(deal==0 || !HistoryDealSelect(deal)) { WriteAck(id,"UNKNOWN","DEAL_UNAVAILABLE"); return; }
   ulong position=(ulong)HistoryDealGetInteger(deal,DEAL_POSITION_ID);
   double price=HistoryDealGetDouble(deal,DEAL_PRICE), filled=HistoryDealGetDouble(deal,DEAL_VOLUME);
   double fee=MathAbs(HistoryDealGetDouble(deal,DEAL_COMMISSION))+MathAbs(HistoryDealGetDouble(deal,DEAL_FEE));
   datetime dealTime=(datetime)HistoryDealGetInteger(deal,DEAL_TIME);
   if(position==0 || price<=0 || filled<=0) { WriteAck(id,"UNKNOWN","FILL_UNAVAILABLE"); return; }
   WriteAck(id,"SENT","",deal,order,position,price,filled,fee,magic,dealTime);
  }

void ProcessCommands()
  {
   string fileName; long search=FileFindFirst("cmd-*.json",fileName);
   if(search==INVALID_HANDLE) return;
   do { ProcessCommand(fileName); } while(FileFindNext(search,fileName));
   FileFindClose(search);
  }

string PositionRows()
  {
   string out="[";
   bool first=true;
   for(int i=0; i<PositionsTotal(); i++)
     {
      ulong ticket=PositionGetTicket(i);
      if(ticket==0 || !PositionSelectByTicket(ticket)) continue;
      if(!first) out+=",";
      first=false;
      out+="{\"ticket\":"+IntegerToString((long)ticket);
      out+=",\"symbol\":"+JsonString(PositionGetString(POSITION_SYMBOL));
      out+=",\"type\":"+IntegerToString(PositionGetInteger(POSITION_TYPE));
      out+=",\"volume\":"+DoubleToString(PositionGetDouble(POSITION_VOLUME),8);
      out+=",\"price\":"+DoubleToString(PositionGetDouble(POSITION_PRICE_OPEN),8);
      out+=",\"magic\":"+IntegerToString(PositionGetInteger(POSITION_MAGIC));
      out+=",\"comment\":"+JsonString(PositionGetString(POSITION_COMMENT))+"}";
     }
   return out+"]";
  }

string DealRows()
  {
   datetime now=TimeCurrent();
   if(!HistorySelect(now-86400,now+60)) return "[]";
   int count=HistoryDealsTotal();
   int first=count-100;
   if(first<0) first=0;
   string out="[";
   bool comma=false;
   for(int i=first; i<count; i++)
     {
      ulong ticket=HistoryDealGetTicket(i);
      if(ticket==0) continue;
      if(comma) out+=",";
      comma=true;
      out+="{\"ticket\":"+IntegerToString((long)ticket);
      out+=",\"order\":"+IntegerToString(HistoryDealGetInteger(ticket,DEAL_ORDER));
      out+=",\"position_id\":"+IntegerToString(HistoryDealGetInteger(ticket,DEAL_POSITION_ID));
      out+=",\"symbol\":"+JsonString(HistoryDealGetString(ticket,DEAL_SYMBOL));
      out+=",\"type\":"+IntegerToString(HistoryDealGetInteger(ticket,DEAL_TYPE));
      out+=",\"entry\":"+IntegerToString(HistoryDealGetInteger(ticket,DEAL_ENTRY));
      out+=",\"volume\":"+DoubleToString(HistoryDealGetDouble(ticket,DEAL_VOLUME),8);
      out+=",\"price\":"+DoubleToString(HistoryDealGetDouble(ticket,DEAL_PRICE),8);
      out+=",\"commission\":"+DoubleToString(HistoryDealGetDouble(ticket,DEAL_COMMISSION),8);
      out+=",\"fee\":"+DoubleToString(HistoryDealGetDouble(ticket,DEAL_FEE),8);
      out+=",\"profit\":"+DoubleToString(HistoryDealGetDouble(ticket,DEAL_PROFIT),8);
      out+=",\"magic\":"+IntegerToString(HistoryDealGetInteger(ticket,DEAL_MAGIC));
      out+=",\"comment\":"+JsonString(HistoryDealGetString(ticket,DEAL_COMMENT))+"}";
     }
   return out+"]";
  }

string OrderRows()
  {
   datetime now=TimeCurrent();
   if(!HistorySelect(now-86400,now+60)) return "[]";
   int count=HistoryOrdersTotal();
   int first=count-100;
   if(first<0) first=0;
   string out="[";
   bool comma=false;
   for(int i=first; i<count; i++)
     {
      ulong ticket=HistoryOrderGetTicket(i);
      if(ticket==0) continue;
      if(comma) out+=",";
      comma=true;
      out+="{\"ticket\":"+IntegerToString((long)ticket);
      out+=",\"symbol\":"+JsonString(HistoryOrderGetString(ticket,ORDER_SYMBOL));
      out+=",\"type\":"+IntegerToString(HistoryOrderGetInteger(ticket,ORDER_TYPE));
      out+=",\"state\":"+IntegerToString(HistoryOrderGetInteger(ticket,ORDER_STATE));
      out+=",\"volume_initial\":"+DoubleToString(HistoryOrderGetDouble(ticket,ORDER_VOLUME_INITIAL),8);
      out+=",\"volume_current\":"+DoubleToString(HistoryOrderGetDouble(ticket,ORDER_VOLUME_CURRENT),8);
      out+=",\"price\":"+DoubleToString(HistoryOrderGetDouble(ticket,ORDER_PRICE_OPEN),8);
      out+=",\"magic\":"+IntegerToString(HistoryOrderGetInteger(ticket,ORDER_MAGIC));
      out+=",\"comment\":"+JsonString(HistoryOrderGetString(ticket,ORDER_COMMENT))+"}";
     }
   return out+"]";
  }

string SymbolRows()
  {
   string out="[";
   for(int i=0; i<ArraySize(CanonicalSymbols); i++)
     {
      if(i>0) out+=",";
      string name=BrokerSymbols[i];
      out+="{\"canonical\":"+JsonString(CanonicalSymbols[i]);
      out+=",\"available\":"+(name!="" ? "true" : "false");
      if(name=="")
        {
         out+=",\"name\":null}";
         continue;
        }
      MqlTick tick;
      bool has_tick=SymbolInfoTick(name,tick);
      out+=",\"name\":"+JsonString(name);
      out+=",\"volume_min\":"+DoubleToString(SymbolInfoDouble(name,SYMBOL_VOLUME_MIN),8);
      out+=",\"volume_step\":"+DoubleToString(SymbolInfoDouble(name,SYMBOL_VOLUME_STEP),8);
      out+=",\"volume_max\":"+DoubleToString(SymbolInfoDouble(name,SYMBOL_VOLUME_MAX),8);
      out+=",\"contract_size\":"+DoubleToString(SymbolInfoDouble(name,SYMBOL_TRADE_CONTRACT_SIZE),8);
      out+=",\"margin_initial\":"+DoubleToString(SymbolInfoDouble(name,SYMBOL_MARGIN_INITIAL),8);
      out+=",\"digits\":"+IntegerToString(SymbolInfoInteger(name,SYMBOL_DIGITS));
      out+=",\"stops_level\":"+IntegerToString(SymbolInfoInteger(name,SYMBOL_TRADE_STOPS_LEVEL));
      out+=",\"tick_size\":"+DoubleToString(SymbolInfoDouble(name,SYMBOL_TRADE_TICK_SIZE),8);
      out+=",\"point\":"+DoubleToString(SymbolInfoDouble(name,SYMBOL_POINT),8);
      out+=",\"bid\":"+(has_tick ? DoubleToString(tick.bid,8) : "null");
      out+=",\"ask\":"+(has_tick ? DoubleToString(tick.ask,8) : "null");
      out+=",\"tick_time_msc\":"+(has_tick ? IntegerToString((long)tick.time_msc) : "null")+"}";
     }
   return out+"]";
  }

string BuildState()
  {
   string state="{\"schema_version\":1,\"generated_at_utc\":"+JsonString(UtcNow());
   bool connected=(bool)TerminalInfoInteger(TERMINAL_CONNECTED);
   bool demo=(AccountInfoInteger(ACCOUNT_TRADE_MODE)==ACCOUNT_TRADE_MODE_DEMO);
   long login=AccountInfoInteger(ACCOUNT_LOGIN);
   string server=AccountInfoString(ACCOUNT_SERVER);
   bool identity=(ExpectedLogin<=0 || login==ExpectedLogin) && (ExpectedServer=="" || server==ExpectedServer);
   state+=",\"status\":"+JsonString(connected && demo && identity && IsWriter ? "READY" : "WAITING_FOR_DEMO");
   state+=",\"connected\":"+(connected ? "true" : "false");
   state+=",\"account\":{\"trade_mode\":"+JsonString(TradeModeName());
   state+=",\"login\":"+IntegerToString(login)+",\"server\":"+JsonString(server);
   state+=",\"trading_enabled\":"+(TradingEnabled ? "true" : "false")+",\"trade_allowed\":"+((bool)MQLInfoInteger(MQL_TRADE_ALLOWED) && (bool)TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) ? "true" : "false");
   if(!connected || !demo || !identity || !IsWriter) return state+"}}";
   state+=",\"margin_mode\":"+JsonString(MarginModeName());
   state+=",\"currency\":"+JsonString(AccountInfoString(ACCOUNT_CURRENCY));
   state+=",\"balance\":"+DoubleToString(AccountInfoDouble(ACCOUNT_BALANCE),2);
   state+=",\"equity\":"+DoubleToString(AccountInfoDouble(ACCOUNT_EQUITY),2);
   state+=",\"margin\":"+DoubleToString(AccountInfoDouble(ACCOUNT_MARGIN),2);
   state+=",\"leverage\":"+IntegerToString(AccountInfoInteger(ACCOUNT_LEVERAGE))+"}";
   state+=",\"positions\":"+PositionRows();
   state+=",\"deals\":"+DealRows();
   state+=",\"orders\":"+OrderRows();
   state+=",\"symbols\":"+SymbolRows()+"}";
   return state;
  }

bool WriteSnapshot()
  {
   // Single writer exports account state; order execution remains disabled by default.
   FileDelete("state.tmp");
   int handle=FileOpen("state.tmp",FILE_WRITE|FILE_TXT|FILE_ANSI,0,CP_UTF8);
   if(handle==INVALID_HANDLE)
     {
      Print("TFBridge: cannot open read-only state output");
      return false;
     }
   string json=BuildState();
   bool wrote=(FileWriteString(handle,json+"\n")>0);
   FileFlush(handle);
   FileClose(handle);
   if(!wrote)
     {
      FileDelete("state.tmp");
      return false;
     }
   return FileMove("state.tmp",0,"state.json",FILE_REWRITE);
  }

void RefreshSymbols()
  {
   // Exact configured names only. No prefix-based discovery.
  }

int OnInit()
  {
   string parts[];
   int count=StringSplit(SymbolsCsv,StringGetCharacter(",",0),parts);
   if(count<1) return INIT_PARAMETERS_INCORRECT;
   string brokerParts[];
   int brokerCount=StringSplit(BrokerSymbolsCsv,StringGetCharacter(",",0),brokerParts);
   if(brokerCount!=count) return INIT_PARAMETERS_INCORRECT;
   ArrayResize(CanonicalSymbols,count);
   ArrayResize(BrokerSymbols,count);
   for(int i=0; i<count; i++)
     {
      StringTrimLeft(parts[i]); StringTrimRight(parts[i]); StringToUpper(parts[i]);
      StringTrimLeft(brokerParts[i]); StringTrimRight(brokerParts[i]);
      CanonicalSymbols[i]=parts[i]; BrokerSymbols[i]=brokerParts[i];
     }
   WriterLock="TFBridge.writer."+IntegerToString((long)AccountInfoInteger(ACCOUNT_LOGIN));
   WriterHeartbeat=WriterLock+".beat";
   IsWriter=AcquireWriter();
   if(SnapshotPeriodMs<100) return INIT_PARAMETERS_INCORRECT;
   HaveDemoAccount=(AccountInfoInteger(ACCOUNT_TRADE_MODE)==ACCOUNT_TRADE_MODE_DEMO);
   if(IsWriter && HaveDemoAccount && TerminalInfoInteger(TERMINAL_CONNECTED))
     {
      RefreshSymbols();
      if(!WriteSnapshot()) Print("TFBridge: initial read-only snapshot write failed");
      else Print("TFBridge: DEMO file bridge active; trading_enabled="+(TradingEnabled ? "true" : "false"));
     }
   else
     {
      if(IsWriter && !WriteSnapshot()) Print("TFBridge: initial waiting-state write failed");
      Print("TFBridge: waiting for connected DEMO account or single-writer lease; mode="+TradeModeName());
     }
   if(!EventSetMillisecondTimer(SnapshotPeriodMs))
     {
      Print("TFBridge: millisecond timer unavailable; using one-second timer");
      if(!EventSetTimer(1))
        {
         Print("TFBridge: timer unavailable; EA stopped");
         return INIT_FAILED;
        }
     }
   return INIT_SUCCEEDED;
  }

void OnDeinit(const int reason)
  {
   EventKillTimer();
   ReleaseWriter();
  }

void OnTimer()
  {
   if(!IsWriter) IsWriter=AcquireWriter();
   if(IsWriter && !OwnsWriter()) IsWriter=false;
   if(!IsWriter) return;
   GlobalVariableSet(WriterHeartbeat,(double)TimeLocal());
   bool connected=(bool)TerminalInfoInteger(TERMINAL_CONNECTED);
   if(!connected || AccountInfoInteger(ACCOUNT_TRADE_MODE)!=ACCOUNT_TRADE_MODE_DEMO)
     {
      HaveDemoAccount=false;
      WriteSnapshot();
      return;
     }
   if(!HaveDemoAccount) Print("TFBridge: DEMO file bridge active; trading_enabled="+(TradingEnabled ? "true" : "false"));
   HaveDemoAccount=true;
   RefreshSymbols();
   if(OwnsWriter()) ProcessCommands();
   if(OwnsWriter()) WriteSnapshot();
  }

void OnTick()
  {
   // Orders are consumed only by the single-writer timer loop.
  }
