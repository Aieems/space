import "./NewsCard.css"

export default function NewsCard({news}){
    return(
        <>
            <div className="newsCard-container">
                <div className="newsCard-text">
                    <h3>{news.title}</h3>
                    <p>{news.text || news.lead}</p>
                </div>
                {news.image && (
                <div className="newsCard-img-container">
                    <img className="newsCard-img" src={news.image} alt="card" />
                </div>
                )}
                
                <p className="newsCard-date">{news.date}</p>
            </div>
        </>
    )
}