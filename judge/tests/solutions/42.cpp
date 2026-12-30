#include <bits/stdc++.h>
using namespace std;
int main(){ios::sync_with_stdio(false);cin.tie(nullptr);int t;cin>>t;string s;getline(cin,s);
while(t--){getline(cin,s);if(!s.empty()&&s.back()=='\r')s.pop_back();string st;bool ok=true;
for(char c:s){if(c=='('||c=='['||c=='{')st.push_back(c);else{char o=c==')'?'(':c==']'?'[':'{';if(st.empty()||st.back()!=o){ok=false;break;}st.pop_back();}}
cout<<(ok&&st.empty()?"YES":"NO")<<'\n';}}
